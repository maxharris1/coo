# Mobile tab bar and install

## How to get to it (user POV)

Sign in as seeded Max. Use the bottom **Main** navigation to switch between the loft, flights, send, sill, and seed store. Open the post office menu and **Settings** for the installation guide.

## Preconditions

- Pass Launch and Doctor in [verify-coo](../SKILL.md). Run shared Drive at desktop 1280x800 and mobile 390x844 using fresh contexts and scratch lanes. Sign in with seeded Max using [Onboarding phone auth](./onboarding-phone-auth.md).
- Use the ordinary desktop Chromium user agent at desktop size. For the mobile guide, configure Chromium's context with an iPhone Safari user agent and touch/mobile emulation before navigation, with viewport 390x844. This exercises Coo's real platform-dependent UI, not iOS browser chrome. Do not dispatch synthetic install events or change the installed flag.

## Driving it with verify-coo

1. At the loft, confirm the navigation landmark **Main** has links named **Loft**, **Flights**, **Send a pigeon**, **Sill**, and **Seeds**. Confirm **Loft** has `aria-current="page"`.
2. Click **Flights**, **Sill**, and **Seeds** in turn. Confirm paths `/flights`, `/sill`, and `/shop`, and that `aria-current="page"` moves to the selected tab. Click **Loft** to return to `/`.
3. Click **Send a pigeon**. Confirm **Who's it for?** at `/send`. Select seeded Priya and click **Next**. Confirm **New pigeon post** and that **Main** navigation is absent in the full-screen composer. Click **Back to the address book**, then **Back to the loft**. Do not release a bird.
4. At the loft, click **Open the post office menu**, then **Settings**. Confirm **Settings** and the row **On your home screen**.
5. On desktop, confirm the value is **No**, not a dead Install action. Navigate to the local `/welcome/install` path and confirm the non-mobile platform advances to `/welcome/loft` with **Where should birds find you?**. Do not submit a location.
6. On mobile (iPhone Safari emulation), confirm the settings row offers **Install**. Click that row and confirm **Put Coo on your home screen**. Click **Install** in the guide. Confirm a dialog named **Add Coo to your home screen**, with **Tap Share**, **Choose Add to Home Screen**, and **Leave Open as Web App on** instructions. Confirm **Close** dismisses the dialog, returning focus to Install. Click **Not now** to close the guide and return to **Settings**. Verify the row still offers Install. No installation has been reported.
7. On mobile, open `/welcome/install` on the seeded, signed-in profile. Confirm **Put Coo on your home screen** and **Step 2 of 3**. Click **Install**, then close the instruction dialog. Click **Not now. Text me when birds land instead.** Confirm `/welcome/loft` and **Where should birds find you?**. Stop before submitting a location.
8. To check the browser-menu fallback, use a separate mobile 390x844 context with Android Chrome mobile/touch emulation and seeded sign-in. Open Settings and the install guide. When there is no native install prompt, wait for **Tap your browser's menu, then Install app** and confirm there is no dead **Install** button in the guide. Dismiss with **Not now**. Do not synthesize prompt events. If a real prompt is available, record the actual branch and mark the no-prompt fallback unverified rather than force it.

## Viewport checks and evidence

- Desktop: the fixed tab bar is centered, at most 430px wide, and sits at the bottom. Navigate with keyboard focus and confirm its selected tab is visible. Check the installation row and the desktop skip behavior.
- Mobile 390x844: the bar fits the full viewport, the central send control rises above it, and all five touch targets are at least 44px in both dimensions. Scroll the Seeds screen to its last content and confirm it remains reachable without being hidden behind the bar or bottom inset. Verify the install guide and its inner dialog fit within the viewport, including all instructions and dismissal controls.
- Follow shared Evidence. Save screenshots of desktop and mobile tab navigation, full-screen composer, and Settings. Save desktop's skip destination and mobile's open install dialog, dismissed guide, and Android fallback if observed. Record selected tab changes, measured touch target sizes, actual platform branch, and sanitized diagnostic counts per viewport.

## Gotchas

An ordinary narrow desktop Chromium window is not an iPhone or Android browser. Set the user agent and emulation at context creation. Do not claim native installation, a real iOS safe-area measurement, push permission, or an OS install prompt from this browser test. The fallback guide is the test surface. Shared Drive deliberately blocks service workers to protect network routing. Never use a hosted app to exercise installation.

## Source paths

- src/components/TabBar*
- src/components/AppShell*
- src/components/shell*
- src/components/tabBarSafeArea.test.ts
- src/app/globals.css
- src/app/*/layout.tsx
- src/app/*/page.tsx
- src/app/*/MainTop*
- src/app/*/more/**
- src/app/*/settings/**
- src/app/*/welcome/install/**
- src/app/*/welcome/loft/**
- src/app/*/send/**
- src/app/*/flights/**
- src/app/*/sill/**
- src/app/*/shop/**
- src/app/api/settings/**
- src/app/api/sync/**
- src/app/manifest.ts
- src/app/InstallReporter.tsx
- src/app/reportInstalled*
- src/app/installable.test.ts
- public/sw.js
- src/lib/platform*
- src/server/services/settings*
- src/server/services/sync*
- src/test/fixtures/platform.ts
- src/test/seedWorld.ts
- scripts/qa/seed.ts
