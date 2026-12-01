# 12. Security and privacy

Coo holds three sensitive things: where people live, their phone numbers and their private
notes. The rules below are requirements, each with a test in some ticket.

## Location

1. **Exact positions are never stored.** A position from the browser or the geocoder is snapped
   to the roost grid (round latitude to 0.002°, longitude to 0.0025°) in the request handler,
   before any database write and before any log line. Only snapped values go further. Roosts,
   home and travel, are always snapped.

   A destination pin the sender places by hand on a send to someone new (`pin` on
   `POST /api/flights/quote` and `POST /api/flights`) is that person's provisional sill, not an
   exact destination. `/send/new` snaps it in the browser and the server snaps it again before
   it is stored in `flights.to_lat/to_lon` and `guest_links.dest_lat/dest_lon`. The pin travels
   only in request bodies and, between `/send/new` and Compose, in `sessionStorage` keyed by
   `placeId`. It is never in a URL, a log line or a `geo_cache` key, and no row holds it unsnapped.
   Its label comes from reverse-geocoding the snapped pin, so the geocoder only ever sees grid
   points. It is never a street, a house number or typed text. `GET /api/geo/place` returns a
   held place's snapped starting point to the user who holds its `placeId`, and nothing else.

   The guess does not become the recipient's home unless they keep it. If they sign up from
   the link and set a roost of their own, `profiles.home_*` holds their snapped roost, not the
   sender's pin. A delivery already in the air keeps the destination it was sent with
   (`docs/11-guest-links.md`).
2. **Addresses are never stored.** If someone searches an address, we keep the snapped point
   and a neighbourhood label. The search text is not saved against the user.
3. **Friends see a roost or a city.** Per friend, `block` (the roost and its neighbourhood
   label) or `city` (the city centre and city name). Default `block`. The API applies this in
   one function, `endpointFor(viewer, subject)` in `lib/game/privacy.ts`; no other code reads
   another person's coordinates, except the admin view in item 7.
4. **Non-friends see nothing.** Not a city, not a distance.
5. **Flights reveal their endpoints** to the two people involved, and to a guest for a guest
   link. That is inherent: a bird drawn landing on a block shows the block.
6. The roost grid is coarse on purpose. In a dense city one cell holds hundreds of homes; in
   the countryside it may hold one. The Loft step offers "Use my town centre instead" for
   anyone who prefers it, which stores the snapped city centre as their roost.
7. **Admins see every roost, snapped.** The handles listed in `config/admins.json` may read
   every profile's active roost (travel when it is on, else home) through `GET /api/atc`, and
   only there. It returns the snapped point, the user id and the handle. It returns no label,
   phone number or note, and it writes nothing to logs. The list holds handles, not secrets.
   A handle is unique and chosen once at onboarding, so the gate is only as strong as that: if
   an admin account were deleted, someone new could take the handle. Remove it from the list
   before deleting that account.

## Notes

1. A note's body and doodle are returned only to its sender, and to its recipient after
   `delivered_at` is set. Before landing the recipient's API responses carry `hasNote: true` and
   nothing more.
2. Note bodies and doodles are never written to logs, analytics, push payloads or text messages.
   Notifications say that a note arrived, not what it says or shows.
3. Notes are stored as plain text and plain JSON strokes in Postgres. They are not end-to-end
   encrypted. Say so in the privacy page. (Supabase encrypts disks at rest.)
4. Render note text as text and a doodle from its strokes. Never as HTML, and never from SVG
   markup or a picture a client sent. A doodle is checked in one place, `validateDoodle`, which
   accepts palette names only and rejects unknown keys.

## Phone numbers

1. Live in Supabase Auth. `profiles` keeps the last four digits only.
2. Never shown to other users. Friends are made by links, not by phone lookup.
3. There is no "find friends from contacts" upload. The Android contact picker returns a name
   to the page for prefill and nothing is sent to the server but the name the sender confirms.
4. A guest's number for a landing text is stored until that one text is sent, then cleared.

## Bug reports

1. A bug report is stored for a person to read during triage. Only the server reads or writes
   `bug_reports`. No browser role can.
2. Reports are deleted with the account.
3. Report text is never written to logs, analytics or push payloads.
4. Triage paraphrases a report. Its text is never copied into a public GitHub issue, and neither
   is the name of the person who sent it.

## Accounts and sessions

- Sign-in is by text code only. Sessions are Supabase's cookies: HttpOnly, Secure, SameSite=Lax.
- State-changing endpoints accept only `POST`, `PUT`, `PATCH`, `DELETE` with a JSON content type
  and check the `Origin` header against the app's domain.
- Supabase Auth's own limits on code requests apply; set them to 5 an hour per number in the dashboard.

## Authorisation

The server connects as the database owner, so row level security does not protect us from our
own bugs. Therefore:

- Every service function takes the acting user's id and every query filters by it. The one
  exception is `getAtc` (`GET /api/atc`), which reads every profile's roost. It checks
  `isAdmin` in `src/server/admin.ts` before any query and answers `not_found` to everyone else
  (Location, item 7).
- "Not yours" and "does not exist" both return `not_found`.
- Each endpoint has a test that calls it as a different user and expects `not_found` or `forbidden`.
- Row level security is still enabled on every table with no browser policy, so the public key in
  the browser can read nothing except the user's own `events` rows. The schema test checks this.

## Secrets and tokens

- Guest link tokens and invite codes are generated with `crypto.randomBytes`.
- Guest link tokens are stored hashed with a pepper. They are never logged; log the link's id.
- `CRON_SECRET` is compared in constant time.
- No secret has a `NEXT_PUBLIC_` name.

## Limits and abuse

- Fixed-window limits in `rate_limits` (`config/game.json` → `limits`).
- Blocking removes the friendship, sends their bird home, hides future contact both ways and
  prevents new friendships between the pair.
- Reports are stored for a person to read.
- All text people type (names, bird names, notes) is length limited and trimmed. Names and bird
  names are checked against a short blocklist of slurs; notes between friends are not filtered.

## Headers

`Content-Security-Policy` allowing self, the Supabase project, the tile host and `blob:` workers
for MapLibre; `X-Content-Type-Options: nosniff`; `Referrer-Policy: strict-origin-when-cross-origin`
(and `no-referrer` under `/b/`); `Permissions-Policy` allowing geolocation for self only.

## Data people can ask for

- Delete account: in Settings. Removes everything described in `docs/03-data-model.md`.
- There is no export in the first build. The shoebox shows every note.

## Pages to write

A plain-language privacy page (`/privacy`) and terms page (`/terms`), linked from the Hello
screen, Settings and the Guest page. The privacy page states: what is kept (phone number, roost,
notes, push subscription, bug reports), what is not (exact location, address, contacts), who
processes it (Supabase, Vercel, Twilio, OpenFreeMap, Photon, Open-Meteo, GitHub), and how to
delete. A person, not an agent, must approve the final text.

## Children

Coo is not for children under 13. The Hello screen says so in small print. Nothing else is done
about age in the first build.
