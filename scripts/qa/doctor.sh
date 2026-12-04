#!/usr/bin/env bash
set -uo pipefail
set +x

lane=${COO_QA_LANE_DIR:-/tmp/coo-qa-lane}
fail=0

report() {
  printf '%s %s\n' "$1" "$2"
  [[ $1 == OK ]] || fail=1
}

for dir in /usr/lib/postgresql/*/bin; do
  if [[ -d $dir ]]; then PATH="$dir:$PATH"; fi
done
export PATH

unset APP_ENV DATABASE_URL PORT NEXT_PUBLIC_SUPABASE_URL GEOCODER_URL WEATHER_URL
if [[ -f $lane/lane.env ]]; then
  report OK lane
  set -a
  source "$lane/lane.env"
  set +a
else
  report FAIL lane
fi

http_code() {
  curl --ipv4 -sS -o /dev/null --max-time 5 -w '%{http_code}' \
    "http://127.0.0.1:${PORT:-3000}$1" 2>/dev/null || true
}

if [[ $(http_code /welcome) == 200 ]]; then
  report OK "http /welcome"
else
  report FAIL "http /welcome"
fi
if [[ $(http_code /api/health) == 200 ]]; then
  report OK "http /api/health"
else
  report FAIL "http /api/health"
fi

sql() {
  [[ -n ${DATABASE_URL:-} ]] || return 1
  psql "$DATABASE_URL" -tAc "$1" 2>/dev/null || return 1
}

one=$(sql 'select 1' || true)
one=${one//[[:space:]]/}
if [[ $one == 1 ]]; then report OK postgres; else report FAIL postgres; fi

count=$(sql 'select count(*) from profiles' || true)
count=${count//[[:space:]]/}
if [[ $count =~ ^[0-9]+$ ]] && (( count >= 3 )); then
  report OK profiles
else
  report FAIL profiles
fi

host_of() {
  local rest=${1#*://}
  rest=${rest#*@}
  rest=${rest%%/*}
  rest=${rest%%[#?]*}
  if [[ $rest == \[* ]]; then
    rest=${rest#\[}
    rest=${rest%%\]*}
  else
    rest=${rest%%:*}
  fi
  printf '%s' "$rest"
}

loopback() {
  case $1 in
    127.0.0.1 | localhost | ::1) return 0 ;;
    *) return 1 ;;
  esac
}

if [[ ${APP_ENV:-} == test ]] \
  && loopback "$(host_of "${DATABASE_URL:-}")" \
  && loopback "$(host_of "${NEXT_PUBLIC_SUPABASE_URL:-}")" \
  && loopback "$(host_of "${GEOCODER_URL:-}")" \
  && loopback "$(host_of "${WEATHER_URL:-}")"; then
  report OK config
else
  report FAIL config
fi

exit "$fail"
