import type { Env } from "@/env";
import { log } from "./log";
import type { Sms } from "./ports/sms";

export function testSms(
  env: Partial<Pick<Env, "APP_ENV" | "VERCEL_ENV">>,
): Sms {
  if (
    env.APP_ENV !== "test" ||
    process.env.APP_ENV !== "test" ||
    env.VERCEL_ENV === "production" ||
    process.env.VERCEL_ENV === "production"
  ) {
    throw new Error("test SMS requires APP_ENV=test outside Vercel production");
  }

  return {
    async send() {
      log.info("sms.stub_sent", { adapter: "test" });
    },
  };
}
