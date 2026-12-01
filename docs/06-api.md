# 06. API, tick and realtime

All endpoints are Next.js route handlers under `/api`. JSON in, JSON out. Unless marked public,
they need a signed-in user with a finished profile; otherwise `401 unauthenticated` or
`409 not_onboarded`. Every body is validated with zod. Every response includes `serverNow`
(epoch ms). Ids are UUID strings. Times are epoch ms.

## Idempotency

A replayed action (same `actionId`) applies no second charge or effect and returns the current state.

## Errors

`{ "error": { "code", "message" } }` with these codes:

| Code | Status | When |
|---|---|---|
| `unauthenticated` | 401 | No session |
| `not_onboarded` | 409 | Session but no finished profile |
| `invalid` | 400 | Body failed validation. `message` names the field (`body` or `doodle` for a note) |
| `not_found` | 404 | No such thing, or it is not yours. Never reveal which |
| `forbidden` | 403 | Blocked, or not a friend |
| `conflict` | 409 | State does not allow it: bird not home, visit over, already claimed, perch full |
| `insufficient_seeds` | 402 | Cannot afford it |
| `rate_limited` | 429 | Over a limit |
| `gone` | 410 | Guest link expired |
| `unavailable` | 503 | An outside service is slow or down. Try again |
| `internal` | 500 | Anything unexpected |

## Shared shapes

```ts
type Place = { lat: number; lon: number; label: string };          // always snapped or a city centre
type Bird = { id, name, breed, look, pronoun, speedMph, focus, navigation, quirks: string[],
  level, miles, deliveries, detours,
  belly, feathers, energy, hungry, scruffy, tired, sulking,          // computed now
  status: 'home'|'scheduled'|'flying'|'visiting'|'busy', busyKind?, busyUntil?,
  jobId: string | null,                                              // running job with a map, else null
  gear: string[], noteLimit: number, canFly: boolean, cannotFlyReason?: string };
type Flight = { id, kind: 'delivery'|'return', status, bird: BirdLite, owner: PersonLite,
  counterpart?: PersonLite, guestName?: string, from: Place, to: Place,
  releaseAt, arriveAt?, distanceMi?, odds?, plan?: FlightPlan, input?: FlightInputPublic,
  placeNames, searchParty?: 'found'|'not_found', role: 'mine'|'incoming', hasNote: boolean };
type Visit = { id, bird: BirdLite, owner: PersonLite, note: { id, body, doodle: Doodle | null, createdAt }, arrivedAt,
  leavesAt, status, snackGiven, returnMi, flight: { distanceMi, durationMs, delayKind } };  // returnMi: the return leg if sent home now
type PersonLite = { id, name, handle };
type Doodle = { v: 1; w: 300; h: 200; strokes: { color: 'ink'|'stamp'|'tomato'|'sun'|'sky'|'mint',
  width: 'fine'|'marker', points: [x: number, y: number][] }[] };  // checked by validateDoodle
```

A note is text, a doodle, or both. Wherever a note is returned, `body` may be `""` when it has a
doodle, and `doodle` is null when it has none.

`FlightInputPublic` is the stored input without the bird's care numbers. A recipient gets the
plan and input of an incoming flight (they need them to animate it) but **never the note**, body
or doodle, until it has landed.

## Sync

### GET /api/sync
First runs the tick steps for rows that belong to or are aimed at this user. Then returns:

```ts
{ serverNow, me: { id, name, handle, inviteCode, seeds, perches, hasBirdbath, espressoShots, loftItems, units, timezone,
    loft: Place & { city: string, travelling: boolean }, installed, settings: {...} },
  birds: Bird[], closet: string[], outfits: Outfit[],
  flights: Flight[],            // scheduled or flying, mine and incoming; plus landed in the last 24 h
  visits: Visit[],              // waiting on my sill
  myVisiting: { birdId, hostName, leavesAt }[],
  egg: { status, deliveriesToGo }, punchCard: { weekStart, deliveries, size, paid },
  jobs: { running, done },      // my job counts by status
  found: string[],              // ids of my untraded finds
  unread: number, friendsCount: number }
```

`me.loftItems` is `profiles.loft_items`: the ids of the loft add-ons bought in the Shop
(`flower-boxes`, `weathervane`, `espresso-cart`), in the order bought, or `[]`.

Also updates `profiles.timezone` if the request header `X-Timezone` differs.

## Onboarding and profile

| Endpoint | Body | Does |
|---|---|---|
| `POST /api/onboarding` | `{ name, handle?, timezone, bird: { name, look, pronoun } }` | Creates the profile (handle generated from the name if missing, made unique), the first bird, starter gear, three default outfits, the first egg, and pays the welcome seeds. Safe to repeat |
| `POST /api/loft` | `{ lat, lon }` or `{ placeId }`, optional `centre: true` | Snaps, looks up the neighbourhood and city, saves the home loft, sets `onboarded_at`. With `centre: true` it saves that place's city centre as the roost ("Use my town centre instead") |
| `POST /api/loft/travel` | `{ on: true, lat, lon }` or `{ on: false }` | Travel switch. `conflict` if changed in the last 12 hours |
| `PATCH /api/settings` | Any of: `name`, `units`, notification switches, quiet hours, `smsFallback`, `installed`. Optional `account`: the user id the client checked | Updates the profile. `conflict` with no write if `account` is not the signed-in user |
| `DELETE /api/account` | `{ confirm: handle }` | See `docs/03-data-model.md` |

## Places

| Endpoint | Does |
|---|---|
| `GET /api/geo/search?q=` | Up to 6 results `{ placeId, label, sublabel, kind: 'neighbourhood'|'city'|'address' }`. Results are held server-side under `placeId` for 10 minutes, and a place saved with `POST /api/loft` stays held for its owner so its town centre can still be chosen; coordinates are not returned |
| `GET /api/geo/place?placeId=` | `{ start: { lat, lon } }`, the held place's snapped point, so a map can open there. Only the signed-in user who holds the `placeId` gets it. Another user, an expired hold or a malformed id is refused with `invalid`. No label, street, house number or search text |
| `GET /api/geo/here?lat=&lon=` | For "use my location": returns the snapped roost label and city. The exact position is used once and dropped |

## Friends

| Endpoint | Body | Does |
|---|---|---|
| `GET /api/friends` | | `[{ id, name, handle, shows, theyShow, where: string, distanceMi, pendingGuest?: ... }]` plus my guest links still waiting |
| `GET /api/invite/[code]` (public) | | `{ name }` of the inviter, for the join page |
| `POST /api/friends/join` | `{ code }` | Creates the friendship, both sides `block`. Notifies the inviter. `conflict` if blocked. Fine to repeat |
| `PATCH /api/friends/[id]` | `{ shows: 'block'|'city' }` | What I let them see |
| `DELETE /api/friends/[id]` | | Unfriend. Flights in the air finish normally |
| `POST /api/friends/[id]/block` | | Blocks and unfriends. A bird of theirs on my sill goes home now. A bird of theirs already in the air to me finishes its flight, but at landing the note is marked returned instead of delivered, I am told nothing, and the bird starts home at once |
| `POST /api/invite/reset` | | New invite code |
| `POST /api/reports` | `{ userId?, guestLinkToken?, reason }` | Files a report |

## Sending

### POST /api/flights/quote
Body: `{ recipients: [{ friendId } | { place: { placeId, pin?: { lat, lon } } }], birdIds?: string[], at?: number[] }`.

`pin` is a destination the sender placed by hand on the map for a held place. The server snaps
it to the roost grid. With it, the leg ends at the snapped pin and `to.label` is the neighbourhood (or city) of the snapped pin.
Without it, the leg ends at the held place's snapped point, as before. If the snapped pin has
no neighbourhood or city, the request is refused with `invalid`. If the geocoder fails, it is
refused with `unavailable`. The held place's label is never used for a pin. See rule 1 of
`docs/12-security-privacy.md`.

For each recipient returns distance, the endpoints' labels, and for each requested time
(default: now) a quote for the given bird, or for each ready bird if none is given:
`{ birdId, releaseAt, leavesAt, airTimeMs, durationMs, arriveAt, odds, roostsOvernight,
fliesInDark, factors: [{ kind: 'headwind'|'tailwind'|'rain'|'downpour'|'cold'|'snow'|'hawk'|
'fair'|'hungry'|'scruffy'|'tired'|'night'|'distance', text, effect }] , sunsetAt, espresso }`.

`durationMs` runs from release to arrival, roosts included. `airTimeMs` is the time in the air,
the sum of the flight's fly segments. `leavesAt` is takeoff, the start of the first fly segment;
it is later than `releaseAt` when a bird released after dark waits at the loft for sunrise.
`fliesInDark` is true when the bird wears night-vision goggles and its route meets the dark, so
it flies on instead of roosting.

`espresso` is the same quote if the sender spends an Espresso shot on this bird:
`{ leavesAt, airTimeMs, durationMs, arriveAt, odds, roostsOvernight, fliesInDark, factors }`.
It is null when the bird wears night-vision goggles or would not roost. The variant flies until
the sunrise that ends the first night (see `docs/04-game-rules.md` section 6), so its odds carry
the `night` factor whenever it flies in the dark. It is offered whether or not the sender holds
a shot; `me.espressoShots` in sync says how many they hold.

`effect` is found by running the engine with and without that one factor: a time difference
("+18 min") for speed factors, an odds difference ("6% off") for odds factors. Weather for
future hours comes from the hourly forecast. Quotes never touch the database except caches.

### POST /api/flights
Body: `{ body, doodle?, sends: [{ friendId | guest: { name, placeId, pin?: { lat, lon } }, birdId, espresso? }], releaseAt? }`.
A guest `pin` works as in the quote: the flight's `to` and the guest link's `dest` are stored
at the snapped pin, labelled by its neighbourhood. Only the sender and the guest-link holder can read it.
The note is checked with `validateNote`: text, a doodle, or both.

In one transaction: checks limits, checks each bird is home, owned, able to fly and that the body
text fits each bird's limit; creates one note per send; then for each send either releases now
(section 5 of `docs/04-game-rules.md`) or stores a `scheduled` flight. For a guest it creates the
guest link and returns the token **once**. Returns `{ flights: Flight[], guestLinks?: [{ flightId, url }] }`.

Weather and place names are fetched before the transaction opens, never inside it.

`espresso: true` on a send spends one of the sender's Espresso shots on that bird when the bird
would roost and is not wearing night-vision goggles. The server sets the flight's
`nightFlightUntilMs` to the sunrise that ends the first night and takes one from
`profiles.espresso_shots`, in the same transaction as the send. When the bird does not need a
shot, the send goes ahead and spends none. Without the flag the count never changes. If the
sends need more shots than the sender holds, the whole request is refused with `conflict`
("No espresso shots left.") and nothing is spent. With `releaseAt`, `espresso: true` is refused
with `invalid` ("Espresso is for sending now.").

### Others

| Endpoint | Does |
|---|---|
| `GET /api/flights?cursor=` | History, newest first, 30 a page |
| `GET /api/flights/[id]` | One flight if I am the owner or the counterpart |
| `POST /api/flights/[id]/cancel` | Scheduled only. Frees the bird, deletes the note |
| `POST /api/flights/[id]/search-party` | Owner only, during a major delay, once. Spends 20 seeds, stores the outcome, recomputes the plan if found. Returns the flight |

## Receiving

| Endpoint | Body | Does |
|---|---|---|
| `POST /api/visits/[id]/reply` | `{ body, doodle? }` | Host only, while `waiting` and before `leavesAt`. The note is checked with `validateNote`: text, a doodle, or both. Creates the reply note and the return flight, sets `replied` |
| `POST /api/visits/[id]/snack` | | Host only, once. Spends 5, feeds the bird, tips the owner |
| `POST /api/visits/[id]/release` | | Host only. Sends the bird home now, without a note |

## Flock

| Endpoint | Body | Does |
|---|---|---|
| `PATCH /api/birds/[id]` | `{ name?, pronoun? }` | Rename |
| `POST /api/birds/[id]/feed` | `{ actionId }` | Home birds only. 3 seeds, belly +50. `actionId` is a uuid made once per tap. See Idempotency |
| `POST /api/birds/[id]/bath` | | Home only. Busy 10 minutes, feathers 100 |
| `POST /api/birds/[id]/nap` | | Home only. Busy 30 minutes, energy +50 at the end |
| `POST /api/birds/[id]/wake` | | Owner only, napping birds only. Before `busy_until` it sets the bird home with the energy gained so far and no nap bonus. Once the nap is due it applies the nap (+50) and sets the bird home. Any other bird (home, bath, job, away) is `conflict` and nothing is written |
| `PUT /api/birds/[id]/gear` | `{ items: string[] }` or `{ outfitId }` | Any of the owner's birds, whatever its status. Validates ownership and one per slot. May put on an item another of the owner's birds wears; that bird keeps it, so every bird can wear an owned item at once |
| `PUT /api/outfits` | `{ outfits: [{ id?, name, items }] }` | Replaces the saved outfits (at most 6) |
| `GET /api/shop` | | Items with `owned`, `affordable`, plus loft items with `owned` (`birdbath` from `profiles.has_birdbath`, the rest from `profiles.loft_items`) and `affordable`, and the next perch. No Espresso shots: those are bought at the espresso cart |
| `POST /api/shop/buy` | `{ itemId, price, actionId }` | Gear id, `birdbath`, `flower-boxes`, `weathervane`, `espresso-cart`, `perch` or `espresso`. `flower-boxes`, `weathervane` and `espresso-cart` are each bought once and appended to `profiles.loft_items`; a second buy is `conflict`. `espresso` is bought from the espresso cart's sheet on Main, never the Shop, and can be bought again and again; each buy adds one to `profiles.espresso_shots`. Buying `espresso` needs `espresso-cart` in the caller's `profiles.loft_items`; a call made without the cart is refused with `conflict` ("You need the espresso cart to buy espresso.") and nothing is charged. Shots already held stay usable on a send with or without the cart. `price` is the price the buyer confirmed. If the current price differs, the answer is `conflict` and nothing is charged. `actionId` is a uuid made once per buy. A replay with the same `actionId` changes nothing and returns the current state. See Idempotency. One transaction |
| `GET /api/earn` | | Punch card, pay table, today's two job offers with jobs left today and current pay, found objects. An offer the owner has a bird running on leaves the list until that job is done, so the list can hold one offer or none |
| `POST /api/jobs` | `{ jobId, birdId }` | Starts an offered job. `conflict` "{bird} is already on that job." while another of the owner's birds is on the same job, and nothing is written |
| `GET /api/jobs/[id]` | | Owner only. `{ job: { id, jobId, text, short, startedAt, endsAt, status, bird: BirdLite, map: { loft: Place, dest: Place } \| null } }`. Both map points are snapped to the roost grid, including a town-centre loft. `map.dest` is the stored snapped point and its label is the job's config short text, never an address. `map` is null for a job with no stored destination (started before 0007) or when the owner has no loft. Another user's id, a missing id and a malformed id are all `not_found` |
| `POST /api/found/trade` | | Trades all found objects |
| `GET /api/aviary` | | Perches, egg, breeds with `owned` |
| `POST /api/eggs/hatch` | `{ name, pronoun }` | Needs a ready egg and a free perch. Returns the new bird |
| `POST /api/birds/roommate` | `{ name, pronoun }` | Onboarded owners with fewer starter birds than `start.birds` and a free perch. Adds the next starter (stats `start.birds[1]`, the start look after the first bird's) for free. `conflict` when none is owed, no perch is free, or the name is taken. Returns `{ bird }` |
| `GET /api/collection` | | Postmarks, badges with progress, birds met |
| `GET /api/notes?friendId=&cursor=` | | Shoebox: delivered notes sent and received, newest first, with the bird and trip summary |

## Notifications

| Endpoint | Does |
|---|---|
| `GET /api/notifications` | Latest 50 |
| `POST /api/notifications/read` | Marks all read |
| `POST /api/push/subscribe` | Body: the browser's `PushSubscription` JSON. Upsert by endpoint |
| `POST /api/push/unsubscribe` | `{ endpoint }` |

## Bug reports

| Endpoint | Body | Does |
|---|---|---|
| `POST /api/bug-reports` | `{ clientKey, body, context: { route, standalone, viewport: { w, h }, timeZone } }` | Stores one private report for triage and returns `{ id }`. Sends nothing out |

- `clientKey` is a UUID the app makes per report. Sending the same `clientKey` again returns the
  same `id`, stores nothing new and uses no slot of the limit.
- `body` is 1 to 2,000 characters after trimming. NUL characters are removed first.
- `route` is at most 200 characters. The server drops the query and fragment and replaces the
  guest link slug (`/b/[slug]`) and invite code (`/join/[code]`). `standalone` is a boolean,
  `viewport.w` and `viewport.h` are whole numbers from 1 to 10,000, and `timeZone` is at most 64
  characters with no control characters.
- The server sets the sender, `status`, the time, and the `userAgent`, `build` and `appEnv`
  fields of `context`. Any other key, at the top level or in `context`, is `invalid`.
- Limit: `limits.bugReportsPerHour` (5) new reports per person per clock hour.
- Errors: `unauthenticated` 401, `not_onboarded` 409, `forbidden` 403 (another site's
  `Origin`), `invalid` 400 (bad body or a content type other than JSON), `rate_limited` 429.

## Guest links (public, rate limited by IP)

| Endpoint | Does |
|---|---|
| `GET /api/guest/[token]` | `{ senderName, recipientName, bird, flight (plan, endpoints, place names), note? }`. The note is present only after landing. Marks `opened_at`. `gone` after expiry |
| `POST /api/guest/[token]/notify` | `{ phone }` Stores the number for one landing text. Requires the consent checkbox value `true` |
| `POST /api/guest/[token]/report` | `{ reason }` Marks the link `reported`, hides the note, tells nobody but the log |
| `POST /api/guest/[token]/claim` | Signed-in. Links the note, the friendship and any waiting visit to this user. See `docs/11-guest-links.md` |

## Internal

| Endpoint | Does |
|---|---|
| `POST /api/cron/tick` | Needs `Authorization: Bearer CRON_SECRET`. Runs the tick. Returns counts |
| `POST /api/dev/clock` | Not in production. `{ addMs }` or `{ toFlight: id }` (jump to one second after that flight's next segment ends) or `{ reset: true }`, each with `ref` (a uuid per operation, so a retry applies once) |
| `GET /api/atc` | Signed in, onboarded and an admin (a handle in `config/admins.json`). Returns `{ lofts: { id, handle, lat, lon }[], birds: (AtcFlight | AtcJob)[] }`. `lofts` has one entry per profile with an active roost (travel when on, else home), snapped, ordered by handle. Profiles with no roost are left out. `birds` lists flights first, then jobs, each ordered by id. An `AtcFlight` is `{ kind: "flight", id, leg: "delivery" | "return", bird: { id, name, look, gear }, from: { lat, lon }, to: { lat, lon }, plan, arriveAt, sender, receiver }`. Every flight with status `flying` and a plan is listed, roosting and delayed birds included. `arriveAt` is the flight's `arrive_at`, or the plan's `arriveAtMs` when that is null. A delivery flies from the owner to the counterpart and a return flies back. `sender` and `receiver` are handles. The guest's name stands in when there is no counterpart. Either is null when the counterpart's account is gone. An `AtcJob` is `{ kind: "job", id, bird, loft: { lat, lon }, dest: { lat, lon }, startedAt, endsAt, owner }`, where `owner` is a handle and `loft` is the owner's active roost. Every running job with a dest whose owner has a roost is listed. Scheduled, landed and cancelled flights, visits, done jobs and jobs without a dest are left out. Every point is snapped and has no label. No phone, note, flight input or label is returned. Times are epoch ms. `not_found` to anyone who is not an admin. See `docs/12-security-privacy.md`, Location item 7 |
| `POST /api/dev/grant` | Not in production. `{ seeds, ref }`. `ref` is a uuid per grant, so a retry pays once |

## The claim pattern

Every time-driven step uses the same shape, so that two runs at once, or a retry after a crash,
do the work exactly once:

```sql
-- inside one transaction per row
update flights set status = 'landed', landed_at = arrive_at
 where id = $1 and status = 'flying' and arrive_at <= $2      -- $2 is clock.now()
 returning *;
-- no row back: someone else did it. Stop.
-- row back: do the rest of the work in this same transaction.
```

To find work: `select id from flights where status = 'flying' and arrive_at <= $1 order by
arrive_at limit 50`, then one transaction per id. Seeds and notifications inside those
transactions are themselves protected by their unique indexes.

## The tick

`tick(deps, { userId? })` runs these steps in order. With `userId` it limits each query to rows
owned by or aimed at that user (that is what `/api/sync` calls). Process at most 50 rows per step
per run and stop after 20 seconds.

1. **Release scheduled flights** whose `release_at` has passed: sample weather, compute the plan
   with `departAtMs = release_at`, set `flying`. If the bird can no longer fly (energy under 15),
   release anyway; a promise is a promise.
2. **Land deliveries.** For each claimed flight:
   1. Set `notes.delivered_at`.
   2. Update the bird: miles, deliveries, detours, care, `status = 'visiting'`.
   3. Insert the visit (`leaves_at = arrive_at + 30 min`).
   4. Pay the owner: `apply_seeds(owner, pay, 'delivery', flight.id)`. "Deliveries paid today" is
      the count of the owner's `delivery` ledger rows since the start of their local day.
   5. Raise `profiles.deliveries_count`. Upsert the punch card; on reaching 10 unpaid,
      `apply_seeds(owner, 50, 'punch_card', flight.id)` and mark paid.
   6. Postmark: insert if new; if inserted, `apply_seeds(owner, 25, 'new_city', flight.id)`.
   7. Egg: if incubating and the count has reached its number, set `ready` and notify.
   8. Badges: update progress, mark earned.
   9. Insert `bird_meetings` for the recipient.
   10. Notifications: `landed-in` to the recipient (reference the visit), `landed-out` to the owner
       (reference the flight). For a guest: set `expires_at`, send the landing text if a phone
       was left, clear the phone.
   11. Insert `events` rows for both people.
3. **End visits** whose `leaves_at` has passed and are still `waiting`: claim by setting `left`,
   then start an empty return flight.
4. **Land returns.** Bird `home`, care settled, miles added. If it carried a note: set
   `delivered_at`, `apply_seeds(owner, 5, 'reply_home', flight.id)`, badge progress, notify the
   owner `reply-home` and the replier `reply-delivered`. Otherwise notify `home-empty`.
   Roll the found object from a hash of the flight id.
5. **Delay notices.** Flying flights whose plan has a major delay segment that has started and
   `delay_notified = false`: notify owner `delayed` and recipient `delayed-in`, set the flag.
6. **Roost notices.** Flying flights with more roost segments started (after the first flying
   segment) than `roosts_notified`: notify owner `roosting`, raise the counter.
7. **Finish jobs** whose `ends_at` has passed: claim by setting `done`, pay, roll the found
   object, set the bird `home`.
8. **Wake birds**: `busy` naps and baths whose `busy_until` has passed: apply the effect, set `home`.
9. **Hungry notices**: home birds whose computed belly is under 30 and `hungry_notified = false`.
10. **Expire guest links** past `expires_at`: set `expired`, set `notes.returned_at`, notify the sender.
11. **Send what is waiting**: notifications with no `push_sent_at` whose `push_held_until` has passed.

Starting a return flight (steps 3 and from `reply`): origin is the delivery's `to`, destination
is the owner's active loft adjusted for the same privacy rule, weather sampled now, hazards for
today, the bird's care as of now, a new flight id.

## Realtime

The browser subscribes with supabase-js to `postgres_changes` inserts on `public.events`
filtered by `user_id=eq.{me}`. On any row it calls `/api/sync`. That is the only direct
database access a browser has, and the policy limits it to the user's own rows.
