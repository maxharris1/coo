#!/usr/bin/env bash
set -euo pipefail
set +x
cd "$(dirname "$0")/../.."

for dir in /usr/lib/postgresql/*/bin; do
  if [[ -d $dir ]]; then PATH="$dir:$PATH"; fi
done
export PATH

lane=${COO_QA_LANE_DIR:-/tmp/coo-qa-lane}
if [[ -f $lane/lane.env ]]; then
  set -a
  source "$lane/lane.env"
  set +a
fi

pidfile=$lane/next.pid
if [[ -f $pidfile ]]; then
  pid=$(tr -d '[:space:]' <"$pidfile")
  if [[ -n $pid ]] && kill -0 "$pid" 2>/dev/null; then
    kill -TERM -- "-$pid" 2>/dev/null || kill -TERM "$pid" 2>/dev/null || true
    for _ in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15; do
      kill -0 "$pid" 2>/dev/null || break
      sleep 0.2
    done
    if kill -0 "$pid" 2>/dev/null; then
      kill -KILL -- "-$pid" 2>/dev/null || kill -KILL "$pid" 2>/dev/null || true
      sleep 0.2
    fi
    if kill -0 "$pid" 2>/dev/null; then
      printf 'Next.js did not stop.\n' >&2
      exit 1
    fi
  fi
  rm -f "$pidfile"
fi

if [[ -n ${PGDATA:-} ]] && pg_ctl -D "$PGDATA" status >/dev/null 2>&1; then
  pg_ctl -D "$PGDATA" stop -m fast >/dev/null
fi

exec bash scripts/qa/boot-lane.sh
