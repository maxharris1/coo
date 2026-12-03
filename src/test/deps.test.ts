import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { authFor, smsFor } from "@/server/deps";
import type { Sms } from "@/server/ports/sms";
import { toE164, type E164 } from "@/lib/phone";
import { testDb } from "./testDb";
import { FakeJar } from "./fakes/jar";
import { makeTestDeps } from "./deps";
import { FakeClock } from "./fakes/clock";
import { FakeGeocoder } from "./fakes/geocoder";
import { FakePush } from "./fakes/push";
import { FakeSms } from "./fakes/sms";
import { FakeWeather } from "./fakes/weather";

const sendNotification = vi.hoisted(() =>
  vi.fn(async () => ({ statusCode: 201, body: "", headers: {} })),
);
vi.mock("web-push", async (actual) => ({
  ...(await actual<typeof import("web-push")>()),
  sendNotification,
}));

const KEYS = [
  "auth",
  "clock",
  "config",
  "db",
  "geocoder",
  "push",
  "sms",
  "weather",
];

describe("makeTestDeps", () => {
  it("builds every dependency from the fakes and testDb", async () => {
    const deps = await makeTestDeps();
    expect(Object.keys(deps).sort()).toEqual(KEYS);
    expect(await deps.db.query("select 1 as one")).toEqual([{ one: 1 }]);
    expect(deps.clock).toBeInstanceOf(FakeClock);
    expect(deps.weather).toBeInstanceOf(FakeWeather);
    expect(deps.geocoder).toBeInstanceOf(FakeGeocoder);
    expect(deps.push).toBeInstanceOf(FakePush);
    expect(deps.sms).toBeInstanceOf(FakeSms);
    const before = deps.clock.now();
    deps.clock.advance(1000);
    expect(deps.clock.now()).toBe(before + 1000);
  });

  it("an override replaces only its key", async () => {
    const clock = new FakeClock(0);
    const deps = await makeTestDeps({ clock });
    expect(deps.clock).toBe(clock);
    expect(deps.weather).toBeInstanceOf(FakeWeather);
  });
});

const phone = toE164("(555) 123-4567") as E164;

describe("makeTestDeps auth", () => {
  it("signs a user in with the test code against its own db and clock", async () => {
    const deps = await makeTestDeps();
    const jar = new FakeJar();
    const id = await deps.auth(jar).verifyCode(phone, "000000");
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    expect(await deps.auth(jar).currentUserId()).toBe(id);
    deps.clock.advance(31 * 24 * 60 * 60 * 1000);
    expect(await deps.auth(jar).currentUserId()).toBeNull();
  });
});

describe("authFor", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  const supabase = {
    NEXT_PUBLIC_SUPABASE_URL: "https://project.supabase.co",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon",
  };

  it("picks test auth when APP_ENV is test", async () => {
    vi.stubGlobal("fetch", () => {
      throw new Error("tests must not call the network");
    });
    const db = await testDb();
    const jar = new FakeJar();
    const env = {
      ...supabase,
      APP_ENV: "test",
      TEST_AUTH_SECRET: "secret",
    } as const;
    const id = await authFor(jar, env, db, new FakeClock(0)).verifyCode(
      phone,
      "000000",
    );
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("still fails closed when APP_ENV is test without a secret", async () => {
    const db = await testDb();
    const env = { ...supabase, APP_ENV: "test" } as const;
    expect(() => authFor(new FakeJar(), env, db, new FakeClock(0))).toThrow(
      /test auth is disabled/,
    );
  });

  it.each(["production", "preview", "development"] as const)(
    "picks Supabase when APP_ENV is %s, even with a test secret",
    async (appEnv) => {
      vi.stubEnv("APP_ENV", appEnv);
      const calls: string[] = [];
      vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
        calls.push(String(input instanceof Request ? input.url : input));
        return Response.json({});
      });
      const db = await testDb();
      const env = { ...supabase, APP_ENV: appEnv, TEST_AUTH_SECRET: "secret" };
      await authFor(new FakeJar(), env, db, new FakeClock(0)).sendCode(phone);
      expect(calls).toEqual([
        expect.stringMatching(
          /^https:\/\/project\.supabase\.co\/auth\/v1\/otp/,
        ),
      ]);
    },
  );
});

const twilioEnv = {
  TWILIO_ACCOUNT_SID: "sid",
  TWILIO_AUTH_TOKEN: "token",
  TWILIO_FROM: "+15555550100",
};

async function expectTwilioSend(sms: Sms) {
  const requests: Request[] = [];
  vi.stubGlobal(
    "fetch",
    async (input: RequestInfo | URL, init?: RequestInit) => {
      requests.push(new Request(input, init));
      return Response.json({ sid: "SM1" }, { status: 201 });
    },
  );
  await sms.send("+15555550123", "hi");
  expect(requests.map((r) => r.url)).toEqual([
    "https://api.twilio.com/2010-04-01/Accounts/sid/Messages.json",
  ]);
  expect(requests[0].headers.get("authorization")).toBe(
    `Basic ${Buffer.from("sid:token").toString("base64")}`,
  );
  expect(
    Object.fromEntries(new URLSearchParams(await requests[0].text())),
  ).toEqual({ To: "+15555550123", From: "+15555550100", Body: "hi" });
}

describe("smsFor", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("refuses a test request on Vercel production", () => {
    vi.stubEnv("APP_ENV", "test");
    vi.stubEnv("VERCEL_ENV", "production");
    expect(() => smsFor({ ...twilioEnv, APP_ENV: "test" })).toThrow(
      /test sms/i,
    );
  });

  it.each(["development", "preview", "production"] as const)(
    "sends through Twilio when APP_ENV is %s",
    async (appEnv) => {
      vi.stubEnv("APP_ENV", appEnv);
      await expectTwilioSend(smsFor({ ...twilioEnv, APP_ENV: appEnv }));
    },
  );
});

describe("makeDeps", () => {
  beforeEach(() => {
    vi.resetModules();
    const env = {
      NEXT_PUBLIC_SUPABASE_URL: "https://project.supabase.co",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon",
      DATABASE_URL: "postgres://user:pass@127.0.0.1:1/none",
      CRON_SECRET: "cron",
      NEXT_PUBLIC_VAPID_PUBLIC_KEY: "vapid-public",
      VAPID_PRIVATE_KEY: "vapid-private",
      VAPID_SUBJECT: "mailto:ops@example.com",
      ...twilioEnv,
      LINK_TOKEN_PEPPER: "pepper",
    };
    for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
    vi.stubEnv("VERCEL_ENV", undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("sends push through web-push and sms through Twilio with the details from env", async () => {
    vi.stubEnv("APP_ENV", "production");
    const { makeDeps } = await import("@/server/deps");
    const deps = await makeDeps();
    expect(Object.keys(deps).sort()).toEqual(KEYS);
    const sub = { endpoint: "https://push.example/x", p256dh: "k", auth: "a" };
    const payload = { title: "t", body: "b", url: "/", tag: "x" };
    await deps.push.send(sub, payload);
    expect(sendNotification).toHaveBeenCalledWith(
      { endpoint: sub.endpoint, keys: { p256dh: "k", auth: "a" } },
      JSON.stringify(payload),
      {
        vapidDetails: {
          subject: "mailto:ops@example.com",
          publicKey: "vapid-public",
          privateKey: "vapid-private",
        },
      },
    );
    await expectTwilioSend(deps.sms);
  });

  it("completes test SMS sends locally and logs one event per send", async () => {
    vi.stubEnv("APP_ENV", "test");
    const db = await testDb();
    vi.spyOn(await import("@/server/db"), "getDb").mockReturnValue(db);
    const fetch = vi.fn(() => {
      throw new Error("tests must not call the network");
    });
    vi.stubGlobal("fetch", fetch);
    const output = vi.spyOn(console, "log").mockImplementation(() => {});
    const { makeDeps } = await import("@/server/deps");
    const deps = await makeDeps();

    await expect(
      deps.sms.send("+15555550123", "fallback text"),
    ).resolves.toBeUndefined();
    await expect(
      deps.sms.send("+15555550124", "guest landing text"),
    ).resolves.toBeUndefined();

    expect(fetch).not.toHaveBeenCalled();
    const record = { level: "info", event: "sms.stub_sent", adapter: "test" };
    expect(
      output.mock.calls.map((args) => args.map((line) => JSON.parse(line))),
    ).toEqual([[record], [record]]);
  });
});

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory())
      return entry.name === "test" ? [] : sourceFiles(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)
      ? [path]
      : [];
  });
}

describe("production code", () => {
  it("never imports src/test", () => {
    const src = join(process.cwd(), "src");
    const offenders = sourceFiles(src).filter((file) =>
      /from\s+["'](@\/test\/|(\.\.?\/)+test\/)/.test(
        readFileSync(file, "utf8"),
      ),
    );
    expect(offenders.map((f) => relative(src, f))).toEqual([]);
  });
});
