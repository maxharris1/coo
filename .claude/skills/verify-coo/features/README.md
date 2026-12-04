# Coo verification map

Use these journeys against the seeded local scratch lane. Read [the verification skill](../SKILL.md) for Launch, Doctor, Drive, Evidence, and Cleanup. Every journey runs at desktop 1280x800 and mobile 390x844. Give each mutating viewport its own fresh scratch lane.

Source path globs use `src/app/*/` for Next route groups because the factory glob parser does not accept literal parentheses.

## Journeys

- [Onboarding phone auth](./onboarding-phone-auth.md) covers the public welcome, phone code, first bird form, and seeded sign-in.
- [Day map tiles](./day-map-tiles.md) covers the local map preview and real day-style tiles at multiple places and zooms.
- [Flights and bird sending](./flights-bird-sending.md) covers the empty Flights tab, friend selection, note composition, and release into the tracker.
- [Earn picker](./earn-picker.md) covers odd job offers, the bird picker, and dismissing and reopening the picker without starting a job.
- [Mobile tab bar and install](./mobile-tab-bar-install.md) covers tab navigation, the settings install guide, and desktop's install fallback.
