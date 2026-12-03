import { readdir, readFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { basename, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import pg from "pg";
import game from "../../config/game.json" with { type: "json" };
import { systemClock, type Clock } from "../../src/server/clock.ts";
import type { Db } from "../../src/server/db.ts";

// Bare Node needs the same @/ paths and JSON imports that Next resolves for the fixture.
async function loadSeedWorld() {
  const src = new URL("../../src/", import.meta.url);
  const fixture = new URL("test/seedWorld.ts", src).href;
  const config = new URL("lib/config.ts", src).href;
  const hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
      if (context.parentURL === fixture && specifier.startsWith("@/")) {
        return nextResolve(
          new URL(specifier.slice(2) + ".ts", src).href,
          context,
        );
      }
      const target = nextResolve(specifier, context);
      if (context.parentURL === config && target.format === "json") {
        return { ...target, importAttributes: { type: "json" } };
      }
      return target;
    },
  });
  try {
    return await import("../../src/test/seedWorld.ts");
  } finally {
    hooks.deregister();
  }
}

export async function applyQaMigrations(db: Db): Promise<void> {
  const supabase = fileURLToPath(new URL("../../supabase/", import.meta.url));
  const migrations = join(supabase, "migrations");
  const files = (await readdir(migrations))
    .filter((name) => name.endsWith(".sql") && name !== "0002_cron.sql")
    .sort();

  await db.tx(async (t) => {
    await t.query(
      "select pg_advisory_xact_lock(hashtext('coo.qa.migrations'))",
    );
    await t.query("create schema if not exists qa");
    await t.query(
      "create table if not exists qa.migrations (filename text primary key)",
    );
    await t.query(
      "create table if not exists qa.seed_runs (name text primary key)",
    );
    for (const path of [
      join(supabase, "test/auth-stub.sql"),
      ...files.map((name) => join(migrations, name)),
    ]) {
      const claimed = await t.query(
        "insert into qa.migrations values ($1) on conflict do nothing returning filename",
        [basename(path)],
      );
      if (claimed.length) await t.query(await readFile(path, "utf8"));
    }
  });
}

export async function seedQaWorld(db: Db, clock: Clock): Promise<void> {
  await db.tx(async (t) => {
    const claimed = await t.query(
      "insert into qa.seed_runs values ('world') on conflict do nothing returning name",
    );
    if (!claimed.length) return;
    const { seedWorld } = await loadSeedWorld();
    const world = await seedWorld(t, clock.now());
    for (const person of Object.values(world)) {
      await t.query("update profiles set perches = $2 where id = $1", [
        person.id,
        game.start.perches,
      ]);
      await t.query(
        "update outfits set id = user_id where user_id = $1 and name = 'Everyday'",
        [person.id],
      );
      await t.query("select public.sync_phone_last4($1)", [person.id]);
    }
  });
}

async function main(): Promise<void> {
  const url = URL.parse(process.env.DATABASE_URL ?? "");
  if (
    !url ||
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) ||
    url.search ||
    url.hash
  ) {
    console.error(
      "DATABASE_URL must be a loopback Postgres URL without query parameters or a fragment.",
    );
    process.exitCode = 1;
    return;
  }

  const client = new pg.Client({
    host: url.hostname === "[::1]" ? "::1" : url.hostname,
    port: url.port ? Number(url.port) : undefined,
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: decodeURIComponent(url.pathname.slice(1)),
  });
  try {
    await client.connect();
    await client.query("begin");
    const tx: Db = {
      query: async (sql, params) =>
        (await client.query(sql, params)).rows ?? [],
      tx: (fn) => fn(tx),
    };
    await applyQaMigrations(tx);
    await seedQaWorld(tx, systemClock);
    await client.query("commit");
  } finally {
    await client.end();
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main().catch(() => {
    console.error(
      "QA database setup failed. Check the local connection and schema.",
    );
    process.exitCode = 1;
  });
}
