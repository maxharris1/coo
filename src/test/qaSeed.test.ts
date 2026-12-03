import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { PGlite, type Transaction } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import game from "../../config/game.json";
import { applyQaMigrations, seedQaWorld } from "../../scripts/qa/seed";
import { toE164 } from "@/lib/phone";
import { TYPE_PARSERS, type Db } from "@/server/db";
import type { Row } from "@/server/rows";
import { testAuth } from "@/server/testAuth";
import { FakeClock } from "./fakes/clock";
import { FakeJar } from "./fakes/jar";

const { start, roost } = game;
const handles = ["max", "priya", "rosa"];
const fixtureTables = [
  "auth.users",
  "profiles",
  "birds",
  "outfits",
  "gear_owned",
  "friendships",
  "seed_ledger",
];

function connection(pg: PGlite | Transaction): Db {
  const db: Db = {
    async query<T>(sql: string, params?: unknown[]) {
      if (params) return (await pg.query<T>(sql, params)).rows;
      const results = await pg.exec(sql);
      return (results.at(-1)?.rows ?? []) as T[];
    },
    tx: (fn) =>
      pg instanceof PGlite ? pg.transaction((t) => fn(connection(t))) : fn(db),
  };
  return db;
}

it("has a valid cloud setup shell script", () => {
  execFileSync("bash", ["-n", "scripts/qa/cloud-setup.sh"]);
});

describe("QA bootstrap", () => {
  let pg: PGlite;
  let db: Db;
  let clock: FakeClock;

  beforeEach(async () => {
    pg = await PGlite.create({ parsers: TYPE_PARSERS });
    db = connection(pg);
    clock = new FakeClock(Date.UTC(2026, 10, 19));
    await applyQaMigrations(db);
  });
  afterEach(async () => {
    vi.unstubAllEnvs();
    await pg.close();
  });

  async function snapshot() {
    return Promise.all(
      fixtureTables.map((table) =>
        db.query(`select * from ${table} order by 1, 2`),
      ),
    );
  }

  it("records the auth stub and all local migrations exactly once", async () => {
    await applyQaMigrations(db);
    const files = readdirSync("supabase/migrations").filter(
      (name) => name.endsWith(".sql") && name !== "0002_cron.sql",
    );
    expect(
      await db.query("select filename from qa.migrations order by filename"),
    ).toEqual(
      [...files, "auth-stub.sql"].sort().map((filename) => ({ filename })),
    );
    expect(await db.query("select loft_items from profiles")).toEqual([]);
  });

  it("seeds configured starter rows and preserves subsequent play on rerun", async () => {
    await seedQaWorld(db, clock);
    const profiles = await db.query<Row<"profiles">>(
      "select * from profiles order by handle",
    );
    expect(profiles.map((p) => p.handle)).toEqual(handles);
    const at = new Date(clock.now());
    for (const [i, p] of profiles.entries()) {
      expect(p).toMatchObject({
        phone_last4: `000${i + 1}`,
        seeds: start.seeds,
        perches: start.perches,
        created_at: at,
        onboarded_at: at,
      });
      for (const [v, step] of [
        [p.home_lat, roost.gridLatDeg],
        [p.home_lon, roost.gridLonDeg],
        [p.home_city_lat, roost.gridLatDeg],
        [p.home_city_lon, roost.gridLonDeg],
      ] as const) {
        expect(v).not.toBeNull();
        const cells = v! / step;
        expect(cells).toBeCloseTo(Math.round(cells), 6);
      }
      expect(
        await db.query(
          "select phone, created_at from auth.users where id = $1",
          [p.id],
        ),
      ).toEqual([{ phone: `1555000000${i + 1}`, created_at: at }]);
      expect(
        await db.query(
          "select delta, reason, ref_id, created_at from seed_ledger where user_id = $1",
          [p.id],
        ),
      ).toEqual([
        { delta: start.seeds, reason: "welcome", ref_id: p.id, created_at: at },
      ]);
      const birds = await db.query<Row<"birds">>(
        "select * from birds where owner_id = $1 order by id",
        [p.id],
      );
      expect(birds).toHaveLength(start.birds.length);
      for (const [i, stats] of start.birds.entries()) {
        expect(birds[i]).toMatchObject({
          speed_mph: stats.speedMph,
          focus: stats.focus,
          navigation: stats.navigation,
          look: start.looks[i],
          ...start.care,
          care_at: at,
          last_fed_at: at,
          hatched_at: at,
        });
      }
      expect(
        await db.query(
          "select gear_id, acquired_at from gear_owned where user_id = $1 order by gear_id",
          [p.id],
        ),
      ).toEqual(
        [...start.gear].sort().map((gear_id) => ({ gear_id, acquired_at: at })),
      );
      expect(
        await db.query("select name, items from outfits where user_id = $1", [
          p.id,
        ]),
      ).toEqual([{ name: "Everyday", items: start.gear }]);
    }
    const [max, priya, rosa] = profiles;
    expect(
      await db.query(
        "select a_id, b_id, status, created_at from friendships order by b_id",
      ),
    ).toEqual(
      [priya, rosa].map((friend) => ({
        a_id: max.id,
        b_id: friend.id,
        status: "accepted",
        created_at: at,
      })),
    );
    await db.query("select apply_seeds($1, -1, 'qa_spend', $1)", [max.id]);
    await db.query("update birds set belly = belly - 1 where owner_id = $1", [
      max.id,
    ]);
    const played = await snapshot();
    clock.advance(60_000);
    await applyQaMigrations(db);
    await seedQaWorld(db, clock);
    expect(await snapshot()).toEqual(played);
  });

  it("rolls back the whole world on failure and allows a retry", async () => {
    await db.query(
      "alter table friendships add constraint fail_seed check (false)",
    );
    await expect(seedQaWorld(db, clock)).rejects.toThrow(/fail_seed/);
    expect(await snapshot()).toEqual(fixtureTables.map(() => []));
    await db.query("alter table friendships drop constraint fail_seed");
    await seedQaWorld(db, clock);
    expect(
      await db.query("select handle from profiles order by handle"),
    ).toEqual(handles.map((handle) => ({ handle })));
  });

  it("assigns the same outfit IDs on independent seed runs", async () => {
    await db.tx(async (t) => {
      const outfits = () =>
        t.query("select user_id, id from outfits order by user_id");
      await t.query("savepoint empty_world");
      await seedQaWorld(t, clock);
      const first = await outfits();
      expect(first).toHaveLength(handles.length);
      await t.query("rollback to savepoint empty_world");
      await seedQaWorld(t, clock);
      expect(await outfits()).toEqual(first);
    });
  });

  it("signs in to the seeded Max profile and verifies the session", async () => {
    vi.stubEnv("APP_ENV", "test");
    vi.stubEnv("VERCEL_ENV", undefined);
    await seedQaWorld(db, clock);
    const [{ id }] = await db.query<{ id: string }>(
      "select id from profiles where handle = 'max'",
    );
    const auth = testAuth(
      new FakeJar(),
      { APP_ENV: "test", TEST_AUTH_SECRET: "qa-test" },
      db,
      clock,
    );
    expect(await auth.verifyCode(toE164("+15550000001")!, "000000")).toBe(id);
    expect(await auth.currentUserId()).toBe(id);
    expect(
      await db.query("select count(*)::int as users from auth.users"),
    ).toEqual([{ users: 3 }]);
  });
});
