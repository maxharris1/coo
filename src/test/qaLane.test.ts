import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";

const laneScripts = [
  "scripts/qa/boot-lane.sh",
  "scripts/qa/doctor.sh",
  "scripts/qa/recover.sh",
];

it("exposes the qa lane npm scripts", () => {
  const scripts = JSON.parse(readFileSync("package.json", "utf8")).scripts;
  expect(scripts["qa:boot"]).toBe("bash scripts/qa/boot-lane.sh");
  expect(scripts["qa:doctor"]).toBe("bash scripts/qa/doctor.sh");
  expect(scripts["qa:recover"]).toBe("bash scripts/qa/recover.sh");
});

it("parses the lane shell scripts", () => {
  for (const script of laneScripts) {
    const result = spawnSync("bash", ["-n", script], { encoding: "utf8" });
    expect(result.status, result.stderr).toBe(0);
  }
});

function doctor(env: Record<string, string>) {
  return spawnSync("bash", ["scripts/qa/doctor.sh"], {
    encoding: "utf8",
    env: { ...process.env, ...env },
  });
}

it("reports a missing lane and ignores inherited loopback env", () => {
  const dir = mkdtempSync(join(tmpdir(), "coo-qa-absent-"));
  rmSync(dir, { recursive: true });
  const result = doctor({
    COO_QA_LANE_DIR: dir,
    APP_ENV: "test",
    PORT: "3000",
    DATABASE_URL: "postgresql://qa@127.0.0.1:1/coo",
    NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
    GEOCODER_URL: "http://127.0.0.1:54321",
    WEATHER_URL: "http://127.0.0.1:54321",
  });
  expect(result.status, result.stdout + result.stderr).not.toBe(0);
  expect(result.stdout).toContain("FAIL lane");
  expect(result.stdout).toContain("FAIL http /welcome");
  expect(result.stdout).toContain("FAIL http /api/health");
  expect(result.stdout).toContain("FAIL config");
});

it("reports closed loopback ports and reads config from lane.env", () => {
  const dir = mkdtempSync(join(tmpdir(), "coo-qa-closed-"));
  try {
    writeFileSync(
      join(dir, "lane.env"),
      [
        "APP_ENV=test",
        "PORT=1",
        "DATABASE_URL=postgresql://qa@127.0.0.1:1/coo",
        "NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321",
        "GEOCODER_URL=http://127.0.0.1:54321",
        "WEATHER_URL=http://127.0.0.1:54321",
        "",
      ].join("\n"),
      { mode: 0o600 },
    );
    const result = doctor({
      COO_QA_LANE_DIR: dir,
      APP_ENV: "production",
      PORT: "9",
      DATABASE_URL: "postgresql://qa@127.0.0.1:9/coo",
      NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:9",
      GEOCODER_URL: "http://127.0.0.1:9",
      WEATHER_URL: "http://127.0.0.1:9",
    });
    const out = result.stdout;
    expect(result.status, out + result.stderr).not.toBe(0);
    expect(out).toContain("OK lane");
    expect(out).toContain("FAIL http /welcome");
    expect(out).toContain("FAIL http /api/health");
    expect(out).toContain("FAIL postgres");
    expect(out).toContain("OK config");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
