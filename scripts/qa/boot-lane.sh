#!/usr/bin/env bash
set -euo pipefail
set +x
cd "$(dirname "$0")/../.."

if (( EUID == 0 )); then
  lane=${COO_QA_LANE_DIR:-/tmp/coo-qa-lane}
  mkdir -p "$lane" .next
  if [[ -d node_modules ]]; then mkdir -p node_modules/.cache; fi
  if ! id -u coo-qa >/dev/null 2>&1; then
    useradd --system --no-create-home --home-dir "$lane" \
      --shell "$(command -v nologin || echo /usr/sbin/nologin)" coo-qa
  fi
  chown -R coo-qa "$lane"
  chgrp coo-qa .
  chmod g+rwx .
  chgrp coo-qa .next
  chmod g+rwx .next
  if [[ -d node_modules/.cache ]]; then
    chgrp coo-qa node_modules/.cache
    chmod g+rwx node_modules/.cache
  fi
  for file in next-env.d.ts tsconfig.json; do
    [[ -f $file ]] || continue
    chgrp coo-qa "$file"
    chmod g+rw "$file"
  done
  exec runuser -u coo-qa --preserve-environment -- env PATH="$PATH" bash "$0" "$@"
fi

[[ -n ${LANG:-} ]] || LANG=C.UTF-8
[[ -n ${LC_ALL:-} ]] || LC_ALL=C.UTF-8
export LANG LC_ALL
unset VERCEL_ENV

for dir in /usr/lib/postgresql/*/bin; do
  if [[ -d $dir ]]; then PATH="$dir:$PATH"; fi
done
export PATH

missing=""
for tool in initdb pg_ctl psql createdb; do
  command -v "$tool" >/dev/null 2>&1 || missing="$missing $tool"
done
if [[ -n $missing ]]; then
  printf 'Missing%s. Run scripts/qa/cloud-setup.sh.\n' "$missing" >&2
  exit 1
fi
for tool in node curl; do
  command -v "$tool" >/dev/null 2>&1 || {
    printf 'Missing %s.\n' "$tool" >&2
    exit 1
  }
done

PORT=${PORT:-3000}
PGPORT=${PGPORT:-55432}
[[ $PORT =~ ^[0-9]+$ && $PGPORT =~ ^[0-9]+$ ]] || {
  printf 'PORT and PGPORT must be numbers.\n' >&2
  exit 1
}
LANE=${COO_QA_LANE_DIR:-/tmp/coo-qa-lane}
PGDATA=$LANE/pgdata
PGSOCK=$LANE/pgsock
sock=$PGSOCK/.s.PGSQL.$PGPORT
if (( ${#sock} > 107 )); then
  printf 'Postgres socket path exceeds 107 bytes.\n' >&2
  exit 1
fi
mkdir -p "$LANE/logs" "$PGSOCK"
chmod 700 "$LANE" "$PGSOCK"

if [[ ! -f $PGDATA/PG_VERSION ]]; then
  rm -rf "$PGDATA"
  if ! initdb -D "$PGDATA" --username="$(id -un)" --auth-local=trust --auth-host=trust \
    >"$LANE/logs/initdb.log" 2>&1; then
    cat "$LANE/logs/initdb.log" >&2
    exit 1
  fi
fi

if ! pg_ctl -D "$PGDATA" status >/dev/null 2>&1; then
  pg_ctl -D "$PGDATA" -l "$LANE/logs/postgres.log" -w \
    -o "-c listen_addresses=127.0.0.1 -c port=${PGPORT} -c unix_socket_directories=${PGSOCK}" \
    start
fi

exists=$(psql -h 127.0.0.1 -p "$PGPORT" -d postgres -tAc \
  "select 1 from pg_database where datname = 'coo'" || true)
exists=${exists//[[:space:]]/}
if [[ $exists != 1 ]]; then
  createdb -h 127.0.0.1 -p "$PGPORT" coo
fi

os_user=$(id -un)
db_user=$(node -e 'process.stdout.write(encodeURIComponent(process.argv[1]))' "$os_user")
tmp=$(mktemp "$LANE/lane.env.XXXXXX")
cat >"$tmp" <<EOF
APP_ENV=test
PORT=${PORT}
PGPORT=${PGPORT}
PGDATA=${PGDATA}
DATABASE_URL=postgresql://${db_user}@127.0.0.1:${PGPORT}/coo
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
NEXT_PUBLIC_SUPABASE_ANON_KEY=qa-local-anon
CRON_SECRET=qa-local-cron
NEXT_PUBLIC_VAPID_PUBLIC_KEY=qa-local-vapid-public
VAPID_PRIVATE_KEY=qa-local-vapid-private
VAPID_SUBJECT=mailto:qa@localhost
TWILIO_ACCOUNT_SID=qa-local-twilio-sid
TWILIO_AUTH_TOKEN=qa-local-twilio-token
TWILIO_FROM=+15550000000
LINK_TOKEN_PEPPER=qa-local-link-pepper
GEOCODER_URL=http://127.0.0.1:54321
WEATHER_URL=http://127.0.0.1:54321
TEST_AUTH_SECRET=qa-local-test-auth
EOF
chmod 600 "$tmp"
mv -f "$tmp" "$LANE/lane.env"
set -a
source "$LANE/lane.env"
set +a

node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/qa/seed.ts

pidfile=$LANE/next.pid
if [[ ! -s $pidfile ]] || ! kill -0 "$(<"$pidfile")" 2>/dev/null; then
  bash -c 'exec setsid ./node_modules/.bin/next dev --hostname 127.0.0.1 --port "$1"' _ "$PORT" \
    >>"$LANE/logs/next.log" 2>&1 </dev/null &
  echo $! >"$pidfile"
fi

deadline=$((SECONDS + 90))
ok=0
while (( SECONDS < deadline )); do
  remain=$((deadline - SECONDS))
  (( remain > 0 )) || break
  if curl --ipv4 -fs --max-time "$remain" -o /dev/null \
    "http://127.0.0.1:${PORT}/api/health" 2>/dev/null; then
    ok=1
    break
  fi
  sleep 0.5
done
if (( ok == 0 )); then
  printf 'Timed out waiting for /api/health.\n' >&2
  exit 1
fi

curl --ipv4 -fsS --max-time 60 -o /dev/null -X POST \
  -H "Authorization: Bearer ${CRON_SECRET}" \
  "http://127.0.0.1:${PORT}/api/cron/tick"

printf 'ready: http://127.0.0.1:%s/\n' "$PORT"
