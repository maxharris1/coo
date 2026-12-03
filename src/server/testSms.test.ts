import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { testSms } from "./testSms";

describe("testSms", () => {
  beforeEach(() => {
    vi.stubEnv("APP_ENV", "test");
    vi.stubEnv("VERCEL_ENV", undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it.each([undefined, "development", "preview", "production"] as const)(
    "refuses supplied or process APP_ENV=%s",
    (appEnv) => {
      expect(() => testSms({ APP_ENV: appEnv })).toThrow(/test sms/i);
      vi.stubEnv("APP_ENV", appEnv);
      expect(() => testSms({ APP_ENV: "test" })).toThrow(/test sms/i);
    },
  );

  it("refuses Vercel production in either environment", () => {
    expect(() =>
      testSms({ APP_ENV: "test", VERCEL_ENV: "production" }),
    ).toThrow(/test sms/i);
    vi.stubEnv("VERCEL_ENV", "production");
    expect(() => testSms({ APP_ENV: "test" })).toThrow(/test sms/i);
  });

  it.each([undefined, "development", "preview"] as const)(
    "logs only the stub event when VERCEL_ENV is %s",
    async (vercelEnv) => {
      vi.stubEnv("VERCEL_ENV", vercelEnv);
      const fetch = vi.fn(() => {
        throw new Error("tests must not call the network");
      });
      vi.stubGlobal("fetch", fetch);
      const outputs = (["log", "info", "warn", "error", "debug"] as const).map(
        (level) => vi.spyOn(console, level).mockImplementation(() => {}),
      );
      const sms = testSms({ APP_ENV: "test", VERCEL_ENV: vercelEnv });

      await sms.send("+15555550123", "a private message with a guest link");

      expect(fetch).not.toHaveBeenCalled();
      const calls = outputs.flatMap((output) => output.mock.calls);
      expect(calls.map((args) => args.map((line) => JSON.parse(line)))).toEqual(
        [[{ level: "info", event: "sms.stub_sent", adapter: "test" }]],
      );
    },
  );
});
