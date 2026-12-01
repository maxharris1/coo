import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { snap } from "@/lib/game/privacy";
import type { OnboardedCaller, Profile } from "@/server/auth";
import { AppError } from "@/server/errors";
import { log } from "@/server/log";
import type { UserId } from "@/server/ports/auth";
import { getAtc } from "@/server/services/atc/get";
import { makeTestDeps, type TestDeps } from "@/test/deps";
import { geoClient } from "@/test/geoRoute";
import { seedWorld, type World } from "@/test/seedWorld";
import { atcGet } from "./get";

const ROUTE = readFileSync(join(__dirname, "route.ts"), "utf8");
const PHONE = { max: "+15550000001", rosa: "+15550000003" };
const NO_LOFT_ID = "00000000-0000-4000-8000-000000000009";
const TRAVEL = { lat: 41.8781, lon: -87.6298 };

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
