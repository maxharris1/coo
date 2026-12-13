# Day map tiles

## How to get to it (user POV)

Open the development map preview at `/dev/map`. Use the **Places**, **Zooms**, and **Modes** navigation to inspect the actual map.

## Preconditions

- Pass Launch and Doctor in [verify-coo](../SKILL.md). Run shared Drive at desktop 1280x800 and mobile 390x844. The map preview is read-only.
- Use the OpenFreeMap-only asset exception in Drive. The development route requires non-production mode. It uses local `public/map/coo-day.style.json` with real remote vector tiles and glyph assets. The Places, Zooms, and Modes controls come from `src/app/dev/map/views.ts`. `src/app/dev/map/qa-views.json` feeds the style tests.

## Driving it with verify-coo

1. Open `/dev/map`. Confirm the **Map** heading, **New York**, **3**, and **Day** links with `aria-current="true"` in their respective navigation groups.
2. Scope clicks to the navigation group of each control. Click **9** in **Zooms**. Confirm the map's accessible name is **Day map of New York at zoom 9**. Wait until the canvas is visibly painted and the requested tiles have loaded. Confirm visible place labels, visible map attribution, and **Map errors: 0**.
3. Click **Rural Pennsylvania** then **12**. Confirm **Day map of Rural Pennsylvania at zoom 12**. Inspect roads and waterways, and confirm zero map errors.
4. Click **Cape Cod** then **15**. Confirm **Day map of Cape Cod at zoom 15**. Inspect loaded water and shoreline and confirm zero map errors.
5. Click **New York**, then **15**. Inspect the parks, greenspace, and visible street labels in the New York view. The day style enables the street-name layer at zoom 15. Confirm the selected place and zoom update, the canvas is not blank, and the map error count is still zero. Record successful real style/manifest/tile/glyph requests as applicable at each step.

## Viewport checks and evidence

- Desktop: check the wide map uses the available preview width (up to 1180px), is centered, and the place and zoom controls are visible without overlap.
- Mobile 390x844: check the controls wrap within the viewport, the canvas fits its width, and you can scroll to **Map errors: 0**. No horizontal document overflow.
- Follow shared Evidence. Save the New York, Rural Pennsylvania, and Cape Cod day views separately per viewport. Record the actual visible map features, load observations, and sanitized network/error counts.

## Gotchas

A canvas alone is not proof of loaded tiles. Check the rendered map and real network observations; a blank, partial, or erroring map fails. If permitted OpenFreeMap assets cannot load in the lane, report the tile assertions as unverified and record the reason. Never use screenshots or fake tiles as live responses.

## Source paths

- src/app/dev/map/**
- src/components/MapView*
- src/components/PinMap*
- src/components/mountMap*
- src/app/*/atc/**
- src/app/*/flights/FlightMapPreview*
- public/map/**
- public/assets/svg/map/**
- assets/svg/map/**
- src/test/realMapLibre.ts
