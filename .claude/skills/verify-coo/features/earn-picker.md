# Earn picker

## How to get to it (user POV)

Sign in as seeded Max. On the loft, click **Open the post office menu**, then **Earn seeds**. The **Odd jobs** section lets you choose a bird for a job.

## Preconditions

- Pass Launch and Doctor in [verify-coo](../SKILL.md). Run shared Drive at desktop 1280x800 and mobile 390x844 with fresh contexts. This is a read-only picker journey; do not choose a bird or start a job.
- Use the seeded login in [Onboarding phone auth](./onboarding-phone-auth.md). Start with Gerald and Brenda both at home, no active odd jobs, and the configured starter seed balance. Job offers rotate with local date. Use the real offers derived from `config/jobs.json`, not a particular hard-coded offer.

## Driving it with verify-coo

1. Click **Open the post office menu**, then the link starting with **Earn seeds**. Confirm `/earn`, **Earn seeds**, a **Post office punch card**, **Every delivery pays**, and **Odd jobs**.
2. Confirm the seed balance matches `config/game.json`'s `start.seeds` and the punch card starts at zero punches. Find two real offers in **Odd jobs** with job text and their duration/pay from `config/jobs.json`.
3. Click the first enabled **Send a bird** button within **Odd jobs**. Confirm a modal dialog named **Who goes?**, with two bird buttons named Gerald and Brenda, and **Close**. The bird names may include look or outfit information in the accessible names.
4. Press Escape and confirm the modal closes, focus returns to the original **Send a bird**, and no job starts. Reopen it. Click **Close** within the dialog and confirm the same behavior.
5. Reopen the same offer. Confirm both birds remain available. Dismiss the picker without choosing either bird. Confirm both offers still say **Send a bird**, the seed balance is unchanged, and no job-start POST request occurred. Reload and confirm the offers and balance remain unchanged.

## Viewport checks and evidence

- Desktop: the modal is centered horizontally at the bottom of the viewport, no wider than 480px. With it open, use Tab and Shift+Tab to confirm focus stays within the dialog.
- Mobile 390x844: the bottom sheet spans the viewport, does not overflow, and covers the background tab bar. Verify each bird button and Close are at least 44px high, and are reachable by touch or scroll.
- Follow shared Evidence. Save the offers, the open picker, and the dismissed picker state per viewport. Record the selected offer text, both available bird names, focus restoration, unchanged balance, and sanitized diagnostic counts.

## Gotchas

The offers depend on date. Verify the actual shown offer against the configuration. Do not click either bird row; it starts a job immediately. If a job is already active, use a fresh scratch lane. Boot does not reset the seed. If Realtime is missing, report affected checks as unverified per Drive, not as a pass.

## Source paths

- src/app/*/earn/**
- src/app/*/jobs/**
- src/app/*/more/**
- src/app/*/shop/**
- src/app/api/earn/**
- src/app/api/jobs/**
- src/app/api/sync/**
- src/app/api/realtime/**
- src/server/services/earn*
- src/server/services/jobs/**
- src/server/services/sync*
- src/lib/game/jobs*
- src/lib/game/jobDest*
- src/components/SyncProvider*
- src/components/MapView*
- config/jobs.json
- config/game.json
- src/test/seedWorld.ts
- scripts/qa/seed.ts
