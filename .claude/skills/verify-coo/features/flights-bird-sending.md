# Flights and bird sending

## How to get to it (user POV)

Sign in as seeded Max. Open **Flights** in the main navigation, then **Send a pigeon** to send a note to a friend.

## Preconditions

- Pass Launch and Doctor in [verify-coo](../SKILL.md). Run shared Drive at desktop 1280x800 and mobile 390x844 with independent fresh scratch lanes. Releasing a bird changes the seeded world.
- Use the seeded login in [Onboarding phone auth](./onboarding-phone-auth.md). The lane starts with Gerald and Brenda, and two friends, Priya and Rosa. It starts without flights or odd jobs.
- Allow only the map assets named in Drive for the real tracker. Use the real API, including the app's weather fallback when local weather is absent. Do not substitute forecast results.

## Driving it with verify-coo

1. Click **Flights** in the **Main** navigation. Confirm the `/flights` heading **Flights** and the seeded empty message **No birds in the air. Suspiciously quiet.**
2. Click **Send a pigeon**. Confirm **Who's it for?** at `/send`. Confirm Priya and Rosa are present in **Friends**.
3. Type Priya into **Search friends and contacts**. Confirm Priya remains and Rosa is filtered out. Select Priya's button. Confirm `aria-pressed="true"` and **Next** becomes a link. Click **Next**.
4. Confirm `/send/write`, **New pigeon post**, Priya as recipient, **Your note**, and **Who's flying?**. Fill the note with short synthetic text. Select Gerald by his visible name. Confirm his button is pressed. **Release Gerald** enables once the note and bird are set. Wait until **Distance**, **Flight time**, and **Arrival odds** are visible, then release. Do not change the release time or add extras.
5. Click **Release Gerald** once. Observe a successful send response and `/send/takeoff/<flight-id>` with wording that Gerald has your note for Priya. Click **Watch the flight**, or follow the automatic transition to `/flights/<flight-id>`. Confirm the tracker names Gerald and Priya and displays **Distance flown**.
6. Click **Back to flights**. Confirm a flight card names Gerald. Reload and confirm that the flight remains present. The initial empty message must no longer appear.

## Viewport checks and evidence

- Desktop: inspect the centered recipient and compose screens. Confirm the search field, two bird options, and note editor do not overlap. Keyboard-reach the release control and check the tracker's route panel.
- Mobile 390x844: verify recipient selection, compose controls, and the release button fit within the width and remain reachable when scrolled. Confirm composing hides the tab bar, and the return to Flights restores it. Check tracker content and navigation are not covered by the bottom bar.
- Follow shared Evidence. Save the empty Flights tab, selected recipient, composed note with the body masked, tracker, and populated Flights tab per viewport. Record the successful release and persisted flight card without recording the note or any credentials.

## Gotchas

The takeoff view automatically transitions after a short animation. Use a locator wait for either the takeoff view or the resulting tracker, not a fixed sleep. A missing local weather endpoint may trigger the app's actual weather fallback; record it and do not claim live weather coverage. A missing Realtime service or map asset failure also limits coverage under Drive. Never route to a hosted weather, Supabase, or messaging endpoint.

## Source paths

- src/app/*/flights/**
- src/app/*/send/**
- src/components/Tracker*
- src/components/Takeoff*
- src/components/MapView*
- src/components/FlightLog*
- src/components/doodle/**
- src/components/SyncProvider*
- src/app/api/flights/**
- src/app/api/friends/**
- src/app/api/sync/**
- src/app/api/realtime/**
- src/server/services/flights/**
- src/server/services/friends*
- src/server/services/sync*
- src/server/services/weather*
- src/server/services/notify/**
- src/server/adapters/openMeteo*
- src/lib/flight/**
- src/test/fixtures/flights.ts
- src/test/fixtures/plannedFlight.ts
- src/test/seedWorld.ts
- scripts/qa/seed.ts
