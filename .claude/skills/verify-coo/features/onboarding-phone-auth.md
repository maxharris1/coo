# Onboarding phone auth

## How to get to it (user POV)

Open `/welcome`. A new person clicks **Get a pigeon**. A returning person clicks **I already have a loft**.

## Preconditions

- Pass Launch and Doctor in [verify-coo](../SKILL.md). Run shared Drive at desktop 1280x800 and mobile 390x844 with separate fresh scratch lanes. Test verification creates an auth user. Stop at the first onboarding step.
- Use the local test auth adapter. The fictional Max number comes from the first entry in `src/test/seedWorld.ts`: country code +1, national number 5550000001. The test code is 000000. For the new account use unused synthetic national number 5550000004. These are test inputs only.

## Driving it with verify-coo

1. Open `/welcome` and confirm the **Get a pigeon** and **I already have a loft** links. Click **Get a pigeon**.
2. On `/sign-in`, confirm **What's your number?**, **Country code**, and **Phone number**. Enter the new synthetic number with country code +1. Click **Text me the code**.
3. Confirm `/sign-in/verify` displays **What's the code?** and six fields named **Digit 1 of 6** through **Digit 6 of 6**. Enter the test code. The last digit submits automatically. Confirm `/welcome/bird`, **Meet your first bird**, and **Step 1 of 3**.
4. Fill **Your name** with QA Tester. Click **Next bird** and confirm the look and carousel count change. Click **Previous bird** and confirm they return. Fill **Name your pigeon** with QA Bird. Confirm the button now reads **Adopt QA Bird**. Stop at this screen without submitting adoption.
5. Open a fresh browser context in the same scratch lane. Return to `/welcome`, click **I already have a loft**, and repeat phone verification with the seeded Max number. Confirm the app opens the loft at `/`, with Gerald and Brenda visible after sync, not the first-bird step.

## Viewport checks and evidence

- Desktop: inspect the centered sign-in and adoption form, including all six code fields and visible carousel arrows. Verify keyboard entry and keyboard focus can reach the adopt button.
- Mobile 390x844: verify the digits fit in one row without clipping. Scroll the first-bird form if needed and confirm the adoption action is reachable and not obscured.
- Follow shared Evidence. Save masked welcome/code and bird-step screenshots, plus the final seeded loft screenshot for each viewport. Record the observed step transitions and sanitized diagnostics.

## Gotchas

The code is only valid locally in test mode. Do not send a real phone number or read the signing secret. Do not invent a session cookie. Do not expand this journey into geocoding or completing the loft setup; local boot does not supply a complete geocoder. If Realtime is unavailable on the seeded loft, report it according to Drive.

## Source paths

- src/app/*/welcome/**
- src/app/*/sign-in/**
- src/app/*/auth.module.css
- src/app/*/join/**
- src/app/*/welcome/**
- src/app/api/auth/**
- src/app/api/onboarding/**
- src/app/api/sync/**
- src/server/services/onboarding*
- src/server/services/sync*
- src/server/auth*
- src/server/testAuth*
- src/server/testSms*
- src/proxy*
- src/components/HatchScene*
- src/components/PronounChips*
- src/components/SyncProvider*
- src/test/seedWorld.ts
- scripts/qa/seed.ts
