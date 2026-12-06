---
base_branch: main
tickets: github
builder:
  harness: claude
reviewer:
  harness: codex
routing:
  budget: medium
review:
  rounds:
    low: 1
    high: 3
  verify: none
  block_on: user-impact
  stop_on: convergence
  pre_ready:
    command: 'if [ -f package.json ]; then base=$(git merge-base HEAD origin/main) && npm ci --prefer-offline --no-audit --no-fund && npm run typecheck && npm run lint && npm test -- --maxWorkers=2 --changed "$base" --passWithNoTests; else echo "No package.json yet (T001 scaffolds the app). Skipping checks."; fi'
    timeout_seconds: 600
ship: merge
hold:
  approver: maxharris1
  paths:
    - supabase/migrations/**
    - .github/**
    - factory.md
    - src/middleware.ts
    - src/proxy.ts
    - src/server/auth.ts
    - src/app/api/cron/**
shared_paths:
  - package.json
  - package-lock.json
  - supabase/migrations/
  - src/app/layout.tsx
feeder:
  max_holders_per_path: 1
skills: []
qa:
  enabled: true
  gate: report
  visual_hold: true
  runners: [claude-cloud, cursor-cloud]
  claude_cloud:
    environment: qa-coo
  cursor_cloud:
    environment: qa-coo
  profile: supabase
  verify: verify-coo
  paths:
    - src/**
    - supabase/functions/**
    - public/**
    - assets/**
  lanes: 1
  setup: bash scripts/qa/cloud-setup.sh
  lane:
    boot: npm run qa:boot
    doctor:
      - npm run qa:doctor
    recover: npm run qa:recover
    base_url: http://127.0.0.1:3000
---

## Review
One reviewer from a different model family than the builder gives the verdict. The reviewer reads the diff. With `review.stop_on: convergence`, rounds then continue while each round cuts the open blocking findings to a new low, and one flat round (no new low) may still continue; the poller grants each such round itself. Two flat rounds in a row, or a flat round that carries a blocker from the round before, stop the review and ask Max, even below the cap.

When a build or fix job hands off a `ready`, `orch job done` first runs `review.pre_ready` at its head. A failure or a timeout refuses the handoff. The fast gate picks tests by import graph, so a test that reads a changed file from disk (a CSS or JSON fixture, say) is not picked; the full suite in GitHub CI catches it. GitHub CI runs typecheck, lint and the full test suite on every push; the production build runs in the separate Vercel check.

The blocking bar is `review.block_on: user-impact`. A reviewer REVISEs only for an unmet acceptance criterion, a failed gate (a test, check or build that fails on this head), a bug a user or the factory would hit in normal operation on a path this PR changed, or a shipped doc this PR made wrong. A problem the base already has does not block unless the PR copies it or newly reaches it. Every other finding is `[follow-up]` from round 1, and the poller parks it on one follow-up issue per PR. From round 2, a round checks the fix.

Check every PR against `AGENTS.md` (the packet's rules for coding agents) and the ticket's acceptance criteria. In this repo, each of these is a failed gate or a bug a user or the factory would hit, and blocks:
- `npm run typecheck`, `npm run lint`, `npm test` or `npm run build` failing, or a test weakened or deleted to make it pass.
- A game number typed into code instead of imported from `config/`.
- Any change to `src/lib/flight/engine.ts` that is not a byte-identical copy of `reference/flight-engine/flightEngine.ts`, unless the same PR regenerates the vectors and updates `docs/05-flight-engine.md`.
- A direct table write from the browser. Lint rejects it. See `eslint.config.mjs`. Do not query tables from the browser. The Realtime subscription to `events` is the exception.
- Server `Date.now()`, zero-argument `new Date()`, or SQL `now()` outside the clock module and migrations. Lint rejects them. See `eslint.config.mjs`.
- A state change outside one database transaction, or one that is not safe to run twice (claim pattern, `docs/06-api.md`); seeds moved without `apply_seeds`.
- Authorization done anywhere but the service layer, or a new endpoint/service without a test that calls it with someone else's id (another user's bird, flight, visit, note or link) and gets `not_found`/refused.
- An exact address or exact coordinates of a person stored, returned or logged; note bodies, phone numbers or link tokens logged.
- A test that calls the network, a new dependency not listed in `docs/02-architecture.md`, a UI kit, invented colours, or redrawn birds.
- A committed secret, key, token or `.env` value.

## Ship
`ship: merge` applies to PRs into `main`. On APPROVE of the covered head with green CI, squash-merge with `--match-head-commit`. Paths in `hold.paths` wait for `hold.approver`. Never push to `main` directly.

## QA
Live App QA runs in `report` mode on the `claude-cloud` and `cursor-cloud` runners (`qa-coo` allowlist-only environments) for diffs touching `qa.paths`, using `scripts/qa/` (`npm run qa:boot`, `npm run qa:doctor`, `npm run qa:recover`) and `.claude/skills/verify-coo/`. `profile: supabase` only labels the result comment's `env=` field; `npm run qa:boot` starts local Supabase, deterministic seed data with a local SMS/Twilio stub, and Next.js at `http://127.0.0.1:3000`. `gate: report` posts results and never blocks ship; promotion to `gate: block` requires 1 real-lane proof + 3 consecutive clean runs (`maxharris1/factory#1038`). `visual_hold: true` holds a passing UI-changing PR with screenshots or video in `awaiting-ok` until an approver posts `/ok <sha>`.

## Context
- Coo is a pigeon messenger: one Next.js (App Router, strict TypeScript) app on Vercel and one Supabase project (Auth by phone, Postgres, Realtime). The spec packet lives in the repo: `README.md`, `AGENTS.md`, `docs/`, `tickets/`, `config/`, `assets/`, `reference/`, `supabase/`. Each issue names its packet ticket (`Packet ticket: T0NN`); read that ticket and every doc under its "Read first" before coding.
- Follow every rule in `AGENTS.md`. Hard rules, in short: numbers come from `config/`; the flight engine is ported unchanged; the server is the only authority (browsers call the API; lint rejects a direct table write, see `eslint.config.mjs`; do not query tables from the browser); time comes from the clock module (lint rejects `Date.now()`, zero-argument `new Date()`, and SQL `now()`, see `eslint.config.mjs`); every state change is one transaction and safe to run twice; money-like things go through `apply_seeds`; never store or return exact addresses or coordinates (snap first), never log note bodies, phone numbers or link tokens; a note is never lost; looks come from `assets/` and the references; copy from `config/copy/` and the mocks; external services sit behind ports and tests use the fakes (no test may call the network); read current third-party docs before writing an adapter; only the dependencies in `docs/02-architecture.md`.
- The service layer does authorization. Every endpoint and service gets a test that uses someone else's id and is refused.
- CI commands: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` (and `npm run e2e` once T046 adds it). All must pass before a PR is ready.
- Never commit secrets. Name environment variables only (`.env.example` lists names with no values); Max sets real values in Vercel and Supabase himself. Never apply migrations, change config or set secrets on a hosted Supabase, Vercel or Twilio project from an agent session; that is ops, tracked in plain issues Max closes.
- Risky areas: `supabase/migrations/`, auth and session middleware (`src/middleware.ts`, `src/proxy.ts`, `src/server/auth.ts`), the cron tick (`src/app/api/cron/`), guest link tokens, account deletion.
- If something in the packet is wrong or contradictory, stop and say so in the PR instead of guessing.
