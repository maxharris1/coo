#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."

missing_pg_tools() (
  for dir in /usr/lib/postgresql/*/bin; do
    if [[ -d $dir ]]; then PATH="$dir:$PATH"; fi
  done
  for tool in initdb pg_ctl psql; do
    "$tool" --version >/dev/null 2>&1 || echo "$tool"
  done
)

npm ci --no-audit --no-fund --include=dev
playwright=./node_modules/.bin/playwright
missing_pg=$(missing_pg_tools)
missing_libs=false
# Playwright counts apt's planned upgrades as missing dependencies.
dry_run_config=$(mktemp)
trap 'rm -f "$dry_run_config"' EXIT
if [[ -n ${APT_CONFIG:-} ]]; then cat -- "$APT_CONFIG" >"$dry_run_config"; fi
printf '\nAPT::Get::Upgrade "false";\n' >>"$dry_run_config"
APT_CONFIG="$dry_run_config" "$playwright" install-deps --dry-run chromium || missing_libs=true

if [[ -n $missing_pg || $missing_libs == true ]]; then
  root=()
  if (( EUID != 0 )); then
    if ! sudo -n true 2>/dev/null; then
      printf 'Installing missing QA prerequisites requires root or passwordless sudo.\n' >&2
      [[ -z $missing_pg ]] || printf 'Missing Postgres commands: %s\n' "$missing_pg" >&2
      [[ $missing_libs == false ]] || echo 'Missing Playwright Chromium system packages.' >&2
      exit 1
    fi
    root=(sudo -n --preserve-env=APT_CONFIG,http_proxy,https_proxy,no_proxy,HTTP_PROXY,HTTPS_PROXY,NO_PROXY)
  fi

  "${root[@]}" flock /usr/sbin env missing_pg="$missing_pg" missing_libs="$missing_libs" \
    node="$(command -v node)" playwright="$playwright" bash -se <<'INSTALL'
policy=/usr/sbin/policy-rc.d
tmp=$(mktemp -d /usr/sbin/.coo-qa.XXXXXX)
trap 'rm -rf "$tmp"' EXIT
printf '#!/bin/sh\nexit 101\n' >"$tmp/deny"
chmod 755 "$tmp/deny"

if [[ -e $policy || -L $policy ]]; then
  cp -aT "$policy" "$tmp/original"
  trap 'mv -Tf "$tmp/original" "$policy" && rm -rf "$tmp"' EXIT
else
  trap 'rm -f "$policy" && rm -rf "$tmp"' EXIT
fi
trap 'exit 1' HUP INT TERM
mv -Tf "$tmp/deny" "$policy"

# Prevent package hooks from activating PackageKit or restarting host services.
export DBUS_SYSTEM_BUS_ADDRESS=unix:path=/dev/null SYSTEMD_OFFLINE=1
export NEEDRESTART_SUSPEND=1 DEBIAN_FRONTEND=noninteractive
if [[ -n $missing_pg ]]; then
  apt-get update
  apt-get install -y --no-install-recommends postgresql postgresql-client
fi
if [[ $missing_libs == true ]]; then "$node" "$playwright" install-deps chromium; fi
INSTALL
fi

missing_pg=$(missing_pg_tools)
if [[ -n $missing_pg ]]; then
  printf 'Missing Postgres commands after installation: %s\n' "$missing_pg" >&2
  exit 1
fi
"$playwright" install chromium
./node_modules/.bin/next --version
