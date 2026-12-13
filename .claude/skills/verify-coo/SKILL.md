---
name: verify-coo
description: Drive Coo's browser journeys against a seeded local scratch lane, at desktop and mobile sizes, with evidence. Use when a QA brief names verify-coo or to verify an app change against the feature map.
---

# Verify Coo

Read [features/README.md](features/README.md) first. Follow the matching journey file. Drive the real Next app and its API against scratch Postgres. Never drive a deployed instance, connect to hosted Supabase or Vercel, or send live Twilio messages.

## Launch

- Use the current checkout's `scripts/qa/boot-lane.sh` and `scripts/qa/doctor.sh` through their npm commands. The lane contract is `COO_QA_LANE_DIR` (default `/tmp/coo-qa-lane`), `PORT` (default `3000`), and `PGPORT` (default `55432`). The scripts generate local test configuration and seed Max, Priya, and Rosa.
- Adopt an existing lane only if the dispatcher explicitly identifies it as its scratch lane for this checkout and run, with its directory and ports. Never adopt an arbitrary listener, inherited environment, or lane directory. Do not use `npm run dev` as a substitute for a seeded boot.
- Before launch or adoption, require an isolated runner with outbound network access restricted to loopback and, only for map assets, the OpenFreeMap destinations under Drive. Apply the restriction to the server as well as the browser, including DNS and proxies. Permit only local scratch services, not arbitrary loopback services or forwarded production endpoints. If isolation or ownership cannot be established, stop and report the journey as unverified. Browser interception alone does not protect server-side calls.
- For a locally owned run, create a short, fresh scratch directory and reserve unused loopback ports. Do not reuse a lane directory to reset a journey. Boot applies migrations and claims its world seed once. Mutating journeys require a fresh lane for each viewport. A dispatcher-owned lane may be used for read-only checks, or for a mutation only when the dispatcher confirms it is fresh and dedicated to that viewport. Run lanes sequentially in a checkout, or use independent checkouts so Next's build cache is not shared between live instances.

From the repo root, with prerequisites already installed by the runner, start a fresh owned lane:

```bash
export COO_QA_LANE_DIR="$(mktemp -d /tmp/coo-qa.XXXXXX)"
export PORT=3000 PGPORT=55432
npm run qa:boot
```

Wait for successful exit and `ready: http://127.0.0.1:<PORT>/`. Record lane ownership and ports, then pass Doctor. If dependencies are absent, use the runner's prepared environment or `scripts/qa/cloud-setup.sh` during authorized setup, before isolated execution. Never install prerequisites from within a journey.

## Doctor

Run `npm run qa:doctor` with the same lane contract before each viewport and after a failure. Require exit 0 and all checks OK: lane, HTTP `/welcome`, HTTP `/api/health`, postgres, profiles, and config. The config check requires test mode and loopback database, Supabase, geocoder, and weather URLs. The health check alone does not establish these facts.

Only run Doctor on a known lane under Launch's network restriction. Doctor sources lane configuration internally and makes a database connection; never use it to probe an unknown lane. Keep test auth and SMS adapters from `src/server/testAuth.ts` and `src/server/testSms.ts`. Never read, source manually, print, or copy dotenv files (including `lane.env`), process environments, credentials, cookies, or tokens. Never supply production configuration.

If any check fails, stop driving the lane. Inspect only sanitized diagnostic event names, status codes, and counts from `logs/next.log` and `logs/postgres.log`. Do not dump logs, request or response bodies, or headers. The boot scripts do not start full Supabase Realtime, geocoder, or weather services. Doctor does not establish their availability. If a required local service is absent, record the affected assertion as unverified. Do not point any adapter at a hosted service or fabricate responses.

## Drive

Run every journey at desktop **1280x800** and mobile **390x844** in fresh browser contexts, with device scale factor recorded. Use the existing Playwright Chromium installation. Use the journey's specified mobile emulation where applicable. Mutating cases require independent scratch lanes as described in Launch, not just independent contexts.

Before creating or navigating any page:

1. Block service workers in the context (`serviceWorkers: "block"`) so cached or worker requests cannot bypass routing. Do not test native installation, offline caching, or push registration in this context.
2. Install context-wide HTTP routing with a default deny. Allow the exact app origin `http://127.0.0.1:<PORT>`, and `http://127.0.0.1:54321` only for the known local test-service endpoint. No wildcard loopback origins or arbitrary ports. For journeys with maps, allow HTTPS GET requests to the exact origin `https://tiles.openfreemap.org` only for the existing asset paths in `public/map/coo-day.style.json`, `public/map/coo-night.style.json`, `src/components/MapView.tsx`, and the planet tile manifest they use. These are `/styles/liberty`, `/planet`, its versioned `/planet/<tileset>/<z>/<x>/<y>.pbf` tiles, `/fonts/<fontstack>/<range>.pbf`, the `/sprites/ofm_f384/ofm` sprite JSON/PNG variants, and the shaded-relief rasters `/natural_earth/ne2sr/<z>/<x>/<y>.png` referenced by the liberty style that `MapView` loads. Match paths, schemes, hosts, ports, and methods, not substrings. Allow no other remote endpoints. Reject URLs with userinfo. Block all non-allowlisted destinations and record a failure. Enforce the same restriction on redirects at every hop; if the routing tool cannot intercept redirected requests, use an enforcing network layer or fail closed. Do not relax the allowlist to get map tiles to render.
3. Install WebSocket routing before navigation. Permit only the app's exact `ws://127.0.0.1:<PORT>` origin for local Next development and `ws://127.0.0.1:54321` for the known local Realtime endpoint. Connect allowed sockets to their real servers. Block and record all other attempts. Require host-level enforcement as well so browser bypasses, redirects, and failed interception cannot leak traffic. If the tooling cannot enforce WebSocket routing, stop.
4. Attach console error, pageerror, requestfailed, HTTP response (status >= 400), and WebSocket observations, including socket errors, before the first navigation. Attach to every new page in the context. Collect sanitized counts and, where needed, an allowlisted origin, route template, method, and status. Never retain raw URLs with query strings, error payloads, request bodies, socket frames, headers, or storage state.

Before running a journey, test the route guard in a disposable context against a reserved URL such as `https://example.invalid/`. Require a recorded rejection before dispatch, with no outbound request. Keep this deliberate negative check separate from the journey error counts. Close that context and install the same guard in each journey context.

Drive with visible links, buttons, text fields, and keyboard input. Locate controls by role and accessible name. Do not seed through the browser, change game state through SQL, call mutation APIs directly, or mint sessions. Use the normal phone UI and the public synthetic fixture values from the onboarding journey. Inspect the rendered state and wait for the expected heading, data, and `document.fonts.ready`. Do not use `networkidle`: sync polling and Realtime can continue indefinitely.

For every viewport, assert zero console errors, pageerrors, failed requests, HTTP >= 400 responses, WebSocket errors, or blocked destinations. Do not mute a class of errors or treat a missing dependency as passing. If a checked path requires a missing local service (e.g. Realtime on port 54321), report the concrete failing observation and mark the affected coverage unverified, even if the UI remains usable. If a journey fails independently of infrastructure, report that failure. Never substitute mocked API responses, tile images, or socket events for this live run.

## Evidence

Write evidence outside the scratch lane to `/tmp/swarm-<pr>/worker-<lane>/<flow-id>/`. Use separate `desktop/` and `mobile/` subdirectories. Save named screenshots at the checkpoints specified by the journey and a text report per viewport. At the flow root, save `after-screenshot.png` from the final observed checkpoint and `pass-test-output.txt` with both viewport results when the journey passes. On failure or unverified coverage, preserve the actual screenshots and a failure or unverified transcript instead of a false pass receipt. Include in each text report:

- Journey ID, local entry path, viewport, device emulation, lane ownership, and Doctor result.
- Each observed action and assertion, including the final state and pass, fail, or unverified verdict with reason.
- Sanitized counts for console errors, pageerrors, failed requests, HTTP >= 400, WebSocket attempts/errors, and blocked destinations.
- Any missing local service and the actual scope of verified coverage.

Mask phone and code inputs, note fields and bodies, and any token-bearing UI in screenshots. Never capture credential or dotenv contents, session cookies, trace archives, HAR files, or unsanitized logs. Take failure evidence too. Preserve evidence through Cleanup.

## Cleanup

- Close your browser contexts. Leave dispatcher-owned lane processes and files for dispatcher cleanup.
- For a lane created by this run, stop only its verified Next process group and Postgres cluster. Boot detaches Next via `setsid` and stores its group leader in `$COO_QA_LANE_DIR/next.pid`. Validate the numeric PID, process owner, working checkout, and process group ID against the recorded launch and port; do not trust a stale PID file. Signal that group with `kill -TERM -- "-$pid"` as its owner and confirm the group has exited. If it has not stopped, revalidate ownership before further action. Do not kill by process name or port.
- Stop only the cluster in the recorded `$COO_QA_LANE_DIR/pgdata` with `pg_ctl -D "$COO_QA_LANE_DIR/pgdata" stop -m fast`. Confirm the cluster and its port belong to the run first. The boot script uses the `coo-qa` OS account when launched as root; run the stop commands as the owning account. Use the Postgres bin directory selected by boot if necessary. If process or cluster ownership cannot be confirmed, leave it alone and report it.
- After both have stopped, remove only the specific scratch directory you created under `/tmp`. Validate that it is nonempty, is the recorded path, is not a symlink, and is not a dispatcher-owned directory. Never delete an arbitrary lane or the evidence directory.
- `scripts/qa/recover.sh` stops and restarts an existing lane and reuses its seeded database. It is neither cleanup nor a fresh mutation baseline. Verify evidence remains readable after cleanup.
