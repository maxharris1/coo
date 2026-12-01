import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import vectors from "../../../../reference/flight-engine/vectors.json";
import { config } from "@/lib/config";
import type { FlightPlan } from "@/lib/flight/engine";
import { snap } from "@/lib/game/privacy";
import type { OnboardedCaller, Profile } from "@/server/auth";
import { AppError } from "@/server/errors";
import { log } from "@/server/log";
import type { UserId } from "@/server/ports/auth";
import { getAtc } from "@/server/services/atc/get";
import { makeTestDeps, type TestDeps } from "@/test/deps";
import { PLAN as DELAYED } from "@/test/fixtures/delayedFlight";
import { insertFlyingDelivery } from "@/test/fixtures/flights";
import { insertPlannedDelivery } from "@/test/fixtures/plannedFlight";
import { insertWaitingVisit } from "@/test/fixtures/visits";
import { geoClient } from "@/test/geoRoute";
import { sendGuestFlight } from "@/test/guestFlight";
import { seedWorld, type World } from "@/test/seedWorld";
import { atcGet } from "./get";

vi.mock("@/env", () => ({
  getEnv: () => ({ LINK_TOKEN_PEPPER: "test-pepper" }),
}));

const ROUTE = readFileSync(join(__dirname, "route.ts"), "utf8");
const PHONE = { max: "+15550000001", rosa: "+15550000003" };
const NO_LOFT_ID = "00000000-0000-4000-8000-000000000009";
const TRAVEL = { lat: 41.8781, lon: -87.6298 };
const ROOSTING = vectors.vectors.find((v) => v.name === "chicago-overnight")!
  .plan as FlightPlan;

let deps: TestDeps;
let world: World;

afterEach(() => vi.restoreAllMocks());

beforeEach(async () => {
  deps = await makeTestDeps();
  deps.clock.set(Date.UTC(2026, 10, 20, 14, 0));
  world = await seedWorld(deps.db, deps.clock.now());
});

const client = () => geoClient(deps, atcGet, "/api/atc");

async function jarOf(who: keyof typeof PHONE) {
  return (await client().signIn(PHONE[who])).jar;
}

async function callerOf(id: string): Promise<OnboardedCaller> {
  const [profile] = await deps.db.query<Profile & { onboarded_at: Date }>(
    "select * from profiles where id = $1",
    [id],
  );
  return { userId: id as UserId, profile };
}

async function makeNetwork() {
  await deps.db.query("update profiles set handle = 'max_8714' where id = $1", [
    world.max.id,
  ]);
  await deps.db.query(
    `update profiles set travel_on = true, travel_lat = $2, travel_lon = $3,
       travel_label = 'Loop', travel_city = 'Chicago',
       travel_city_lat = 41.88, travel_city_lon = -87.63
     where id = $1`,
    [world.rosa.id, TRAVEL.lat, TRAVEL.lon],
  );
  const now = new Date(deps.clock.now()).toISOString();
  await deps.db.query(
    "insert into auth.users (id, phone, created_at) values ($1, '15550000009', $2)",
    [NO_LOFT_ID, now],
  );
  await deps.db.query(
    `insert into profiles (id, name, handle, invite_code, onboarded_at, created_at)
     values ($1, 'Nobody', 'nobody', 'seed-nobody', $2, $2)`,
    [NO_LOFT_ID, now],
  );
}

function points(value: unknown): { lat: number; lon: number }[] {
  if (Array.isArray(value)) return value.flatMap(points);
  if (typeof value !== "object" || value === null) return [];
  const own =
    "lat" in value && "lon" in value
      ? [{ lat: value.lat as number, lon: value.lon as number }]
      : [];
  return [...own, ...Object.values(value).flatMap(points)];
}

function keys(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(keys);
  if (typeof value !== "object" || value === null) return [];
  return Object.entries(value).flatMap(([k, v]) => [k, ...keys(v)]);
}

describe("src/app/api/atc/route.ts", () => {
  it("holds only imports and the GET export", () => {
    const lines = ROUTE.split("\n").filter((line) => line.trim() !== "");
    const exports = lines.filter((line) => !line.startsWith("import "));
    expect(exports).toEqual(["export const GET = atcGet(jsonRoute);"]);
  });
});

describe("GET /api/atc", () => {
  it("refuses a request without a session as 401", async () => {
    const { status, json } = await client().get({});
    expect(status).toBe(401);
    expect(json.error.code).toBe("unauthenticated");
  });

  it("answers a signed-in user who is not an admin with 404 not_found", async () => {
    const { status, json } = await client().get({}, await jarOf("rosa"));
    expect(status).toBe(404);
    expect(json.error.code).toBe("not_found");
  });

  it("gives the admin every active loft, snapped and sorted by handle", async () => {
    await makeNetwork();
    const jar = await jarOf("max");
    const spies = [
      ...(["log", "info", "warn", "error", "debug"] as const).map((level) =>
        vi.spyOn(console, level),
      ),
      ...(["info", "warn", "error"] as const).map((level) =>
        vi.spyOn(log, level),
      ),
    ];

    const { status, json } = await client().get({}, jar);

    expect(status).toBe(200);
    expect(json).toEqual({
      lofts: [
        { id: world.max.id, handle: "max_8714", ...snap(40.73, -73.9875) },
        { id: world.priya.id, handle: "priya", ...snap(39.952, -75.165) },
        { id: world.rosa.id, handle: "rosa", ...snap(TRAVEL.lat, TRAVEL.lon) },
      ],
      birds: [],
      serverNow: deps.clock.now(),
    });
    expect(json.lofts.map((l: { id: string }) => l.id)).not.toContain(
      NO_LOFT_ID,
    );
    for (const loft of json.lofts)
      expect(Object.keys(loft).sort()).toEqual(["handle", "id", "lat", "lon"]);
    for (const p of points(json)) expect(snap(p.lat, p.lon)).toEqual(p);
    expect(
      keys(json).filter((k) =>
        ["phone", "phoneLast4", "note", "body", "label"].includes(k),
      ),
    ).toEqual([]);
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });
});

describe("getAtc", () => {
  it("rejects a caller who is not an admin with not_found", async () => {
    await makeNetwork();
    const rosa = await callerOf(world.rosa.id);
    await expect(getAtc(deps, rosa)).rejects.toMatchObject({
      constructor: AppError,
      code: "not_found",
    });
  });

  it("rejects max under the original handle with not_found", async () => {
    const max = await callerOf(world.max.id);
    expect(max.profile.handle).toBe("max");
    await expect(getAtc(deps, max)).rejects.toMatchObject({
      constructor: AppError,
      code: "not_found",
    });
  });
});

describe("GET /api/atc birds", () => {
  type Point = { lat: number; lon: number };
  const MAX_HOME = { lat: 40.73, lon: -73.9875 };
  const PRIYA_HOME = { lat: 39.952, lon: -75.165 };
  const ROSA_HOME = { lat: 40.708, lon: -73.9575 };
  const DEST = { lat: 41.9484, lon: -87.6553 };
  const HOUR = 60 * 60_000;
  const [JOB, OTHER_JOB] = config.jobs.jobs;

  const iso = (ms: number) => new Date(ms).toISOString();

  async function addBird(ownerId: string, name: string): Promise<string> {
    const [{ id }] = await deps.db.query<{ id: string }>(
      `insert into birds (owner_id, name, speed_mph, focus, navigation,
         care_at, last_fed_at, hatched_at)
       values ($1, $2, $3, $4, $5, $6, $6, $6) returning id`,
      [ownerId, name, 40, 3, 3, iso(deps.clock.now())],
    );
    return id;
  }

  async function addFlight(f: {
    kind: "delivery" | "return";
    birdId: string;
    ownerId: string;
    counterpartId: string | null;
    guestLinkId?: string;
    from: Point;
    to: Point;
    status: "scheduled" | "flying" | "landed";
    plan: FlightPlan | null;
  }): Promise<string> {
    const now = deps.clock.now();
    const [{ id }] = await deps.db.query<{ id: string }>(
      `insert into flights (kind, bird_id, owner_id, counterpart_id, guest_link_id,
         from_lat, from_lon, from_label, to_lat, to_lon, to_label,
         status, release_at, arrive_at, plan, created_at)
       values ($1, $2, $3, $4, $5, $6, $7, 'From', $8, $9, 'To', $10, $11, $12, $13, $11)
       returning id`,
      [
        f.kind,
        f.birdId,
        f.ownerId,
        f.counterpartId,
        f.guestLinkId ?? null,
        f.from.lat,
        f.from.lon,
        f.to.lat,
        f.to.lon,
        f.status,
        iso(now),
        f.plan ? iso(f.plan.arriveAtMs) : null,
        f.plan ? JSON.stringify(f.plan) : null,
      ],
    );
    return id;
  }

  async function addJob(j: {
    userId: string;
    birdId: string;
    jobId: string;
    status: "running" | "done";
    dest: Point | null;
  }): Promise<string> {
    const now = deps.clock.now();
    const [{ id }] = await deps.db.query<{ id: string }>(
      `insert into jobs (user_id, bird_id, job_id, pay, started_at, ends_at, status,
         dest_lat, dest_lon, dest_label)
       values ($1, $2, $3, 1, $4, $5, $6, $7, $8, $9) returning id`,
      [
        j.userId,
        j.birdId,
        j.jobId,
        iso(now),
        iso(now + HOUR),
        j.status,
        j.dest?.lat ?? null,
        j.dest?.lon ?? null,
        j.dest ? "Wrigley" : null,
      ],
    );
    return id;
  }

  it("lists every flying bird with a plan and every mapped running job", async () => {
    await makeNetwork();
    const now = deps.clock.now();
    const guest = await sendGuestFlight(deps, world);
    const [{ guest_link_id: guestLinkId }] = await deps.db.query<{
      guest_link_id: string;
    }>("select guest_link_id from flights where id = $1", [guest.flightId]);

    const delivery = await insertPlannedDelivery(deps.db, world, now, {
      from: world.rosa,
      to: world.priya,
    });
    const back = await addFlight({
      kind: "return",
      birdId: world.priya.birds[0].id,
      ownerId: world.priya.id,
      counterpartId: world.rosa.id,
      from: TRAVEL,
      to: PRIYA_HOME,
      status: "flying",
      plan: DELAYED,
    });
    const guestBack = await addFlight({
      kind: "return",
      birdId: world.max.birds[1].id,
      ownerId: world.max.id,
      counterpartId: null,
      guestLinkId,
      from: ROSA_HOME,
      to: MAX_HOME,
      status: "flying",
      plan: DELAYED,
    });
    const roosting = await addFlight({
      kind: "delivery",
      birdId: world.priya.birds[1].id,
      ownerId: world.priya.id,
      counterpartId: world.max.id,
      from: PRIYA_HOME,
      to: MAX_HOME,
      status: "flying",
      plan: ROOSTING,
    });
    const delayed = await addFlight({
      kind: "delivery",
      birdId: world.rosa.birds[1].id,
      ownerId: world.rosa.id,
      counterpartId: world.max.id,
      from: ROSA_HOME,
      to: MAX_HOME,
      status: "flying",
      plan: DELAYED,
    });
    const orphan = await addFlight({
      kind: "delivery",
      birdId: await addBird(world.max.id, "Orphan"),
      ownerId: world.max.id,
      counterpartId: null,
      from: MAX_HOME,
      to: PRIYA_HOME,
      status: "flying",
      plan: DELAYED,
    });
    const jobBird = await addBird(world.rosa.id, "Worker");
    const job = await addJob({
      userId: world.rosa.id,
      birdId: jobBird,
      jobId: JOB.id,
      status: "running",
      dest: DEST,
    });

    const omitted = [
      await addFlight({
        kind: "delivery",
        birdId: await addBird(world.max.id, "Later"),
        ownerId: world.max.id,
        counterpartId: world.priya.id,
        from: MAX_HOME,
        to: PRIYA_HOME,
        status: "scheduled",
        plan: null,
      }),
      await addFlight({
        kind: "delivery",
        birdId: world.priya.birds[0].id,
        ownerId: world.priya.id,
        counterpartId: world.max.id,
        from: PRIYA_HOME,
        to: MAX_HOME,
        status: "landed",
        plan: DELAYED,
      }),
      (
        await insertWaitingVisit(deps.db, world, now, {
          birdId: await addBird(world.max.id, "Guest"),
        })
      ).flightId,
      (
        await insertFlyingDelivery(deps.db, world, now, {
          birdId: await addBird(world.max.id, "Planless"),
        })
      ).flightId,
      await addJob({
        userId: world.rosa.id,
        birdId: await addBird(world.rosa.id, "Errand"),
        jobId: OTHER_JOB.id,
        status: "running",
        dest: null,
      }),
      await addJob({
        userId: world.rosa.id,
        birdId: jobBird,
        jobId: JOB.id,
        status: "done",
        dest: DEST,
      }),
      await addJob({
        userId: NO_LOFT_ID,
        birdId: await addBird(NO_LOFT_ID, "Stray"),
        jobId: JOB.id,
        status: "running",
        dest: DEST,
      }),
    ];
    const [stored] = await deps.db.query<{ plan: FlightPlan }>(
      "select plan from flights where id = $1",
      [delivery.flightId],
    );

    const jar = await jarOf("max");
    const spies = [
      ...(["log", "info", "warn", "error", "debug"] as const).map((level) =>
        vi.spyOn(console, level),
      ),
      ...(["info", "warn", "error"] as const).map((level) =>
        vi.spyOn(log, level),
      ),
    ];

    const { status, json } = await client().get({}, jar);

    expect(status).toBe(200);
    const flightIds = [
      delivery.flightId,
      back,
      guest.flightId,
      guestBack,
      roosting,
      delayed,
      orphan,
    ].sort();
    expect(json.birds.map((b: { id: string }) => b.id)).toEqual([
      ...flightIds,
      job,
    ]);
    for (const id of omitted)
      expect(json.birds.map((b: { id: string }) => b.id)).not.toContain(id);

    const byId = new Map<string, Record<string, unknown>>(
      json.birds.map((b: { id: string }) => [b.id, b]),
    );
    expect(byId.get(delivery.flightId)).toEqual({
      kind: "flight",
      id: delivery.flightId,
      leg: "delivery",
      bird: {
        id: world.rosa.birds[0].id,
        name: "Lou",
        look: config.game.start.looks[0],
        gear: [],
      },
      from: snap(ROSA_HOME.lat, ROSA_HOME.lon),
      to: snap(PRIYA_HOME.lat, PRIYA_HOME.lon),
      plan: stored.plan,
      arriveAt: delivery.arriveAtMs,
      sender: "rosa",
      receiver: "priya",
    });
    expect(byId.get(job)).toEqual({
      kind: "job",
      id: job,
      bird: { id: jobBird, name: "Worker", look: "gerald", gear: [] },
      loft: snap(TRAVEL.lat, TRAVEL.lon),
      dest: snap(DEST.lat, DEST.lon),
      startedAt: now,
      endsAt: now + HOUR,
      owner: "rosa",
    });
    const parties = (id: string) => {
      const b = byId.get(id)!;
      return { leg: b.leg, sender: b.sender, receiver: b.receiver };
    };
    expect(parties(back)).toEqual({
      leg: "return",
      sender: "rosa",
      receiver: "priya",
    });
    expect(parties(guest.flightId)).toEqual({
      leg: "delivery",
      sender: "max_8714",
      receiver: "Sam",
    });
    expect(byId.get(guest.flightId)!.arriveAt).toBe(guest.arriveAt);
    expect(byId.get(guest.flightId)!.plan).toMatchObject({
      arriveAtMs: guest.arriveAt,
    });
    expect(parties(guestBack)).toEqual({
      leg: "return",
      sender: "Sam",
      receiver: "max_8714",
    });
    expect(parties(orphan)).toEqual({
      leg: "delivery",
      sender: "max_8714",
      receiver: null,
    });
    expect(byId.get(roosting)!.plan).toEqual(ROOSTING);
    expect(ROOSTING.segments.map((s) => s.kind)).toContain("roost");
    expect(byId.get(delayed)!.plan).toEqual(DELAYED);
    expect(DELAYED.segments.map((s) => s.kind)).toContain("delay");

    for (const p of points(json)) expect(snap(p.lat, p.lon)).toEqual(p);
    expect(
      keys(json).filter((k) =>
        [
          "phone",
          "phoneLast4",
          "note",
          "noteId",
          "body",
          "input",
          "label",
          "hasNote",
        ].includes(k),
      ),
    ).toEqual([]);
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });

  it("takes arriveAt from the plan when a flying flight has no arrive_at", async () => {
    await makeNetwork();
    const delivery = await insertPlannedDelivery(
      deps.db,
      world,
      deps.clock.now(),
      { from: world.rosa, to: world.priya },
    );
    await deps.db.query("update flights set arrive_at = null where id = $1", [
      delivery.flightId,
    ]);

    const { status, json } = await client().get({}, await jarOf("max"));

    expect(status).toBe(200);
    expect(json.birds).toEqual([
      expect.objectContaining({
        id: delivery.flightId,
        arriveAt: delivery.arriveAtMs,
        sender: "rosa",
        receiver: "priya",
      }),
    ]);
  });
});
