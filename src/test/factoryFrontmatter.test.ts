import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "..", "..");
const read = (path: string) => readFileSync(join(ROOT, path), "utf8");

const KEY_PATHS = [
  "base_branch",
  "tickets",
  "builder.harness",
  "reviewer.harness",
  "routing.budget",
  "review.rounds.low",
  "review.rounds.high",
  "review.verify",
  "review.block_on",
  "review.stop_on",
  "review.pre_ready.command",
  "review.pre_ready.timeout_seconds",
  "ship",
  "hold.approver",
  "hold.paths",
  "shared_paths",
  "feeder.max_holders_per_path",
  "skills",
  "qa.enabled",
  "qa.gate",
  "qa.visual_hold",
  "qa.runners",
  "qa.claude_cloud.environment",
  "qa.cursor_cloud.environment",
  "qa.profile",
  "qa.verify",
  "qa.paths",
  "qa.lanes",
  "qa.setup",
  "qa.lane.boot",
  "qa.lane.doctor",
  "qa.lane.recover",
  "qa.lane.base_url",
];

const TIME_LINE =
  "- **Time comes from the clock module.** Lint rejects `Date.now()`, zero-argument `new Date()`, and SQL `now()` outside `src/server/clock.ts` and `supabase/migrations`. See `eslint.config.mjs`.";

const AUTHORITY_LINE =
  "- **The server is the only authority.** Browsers call the API. Lint rejects a direct table write. See `eslint.config.mjs`. Do not query tables from the browser. The Realtime subscription to `events` is the exception.";

function frontmatter(text: string): string {
  const match = text.match(/^---\n([\s\S]*?)\n---/);
  if (!match) throw new Error("factory.md has no frontmatter");
  return match[1];
}

function keyPaths(yaml: string): Set<string> {
  const found = new Set<string>();
  const stack: { indent: number; key: string }[] = [];
  for (const line of yaml.split("\n")) {
    const keyMatch = /^(\s*)([A-Za-z0-9_]+):/.exec(line);
    if (!keyMatch) continue;
    const indent = keyMatch[1].length;
    while (stack.length > 0 && stack[stack.length - 1].indent >= indent) stack.pop();
    const path = [...stack.map((frame) => frame.key), keyMatch[2]].join(".");
    found.add(path);
    stack.push({ indent, key: keyMatch[2] });
  }
  return found;
}

function reviewSection(text: string): string {
  const flat = text.replace(/\s+/g, " ");
  const start = flat.indexOf("## Review");
  return flat.slice(start, flat.indexOf("## ", start + 3));
}

describe("factory.md frontmatter", () => {
  it("keeps every configuration key", () => {
    const paths = keyPaths(frontmatter(read("factory.md")));
    for (const path of KEY_PATHS) expect(paths, path).toContain(path);
  });

  it("keeps the user-impact phrase and drops the stale timeout prose", () => {
    const review = reviewSection(read("factory.md"));
    expect(review).toContain(
      "a bug a user or the factory would hit in normal operation on a path this PR changed",
    );
    expect(review).not.toContain("300-second");
  });
});

describe("AGENTS.md enforced rules", () => {
  it("points each enforced hard rule at eslint on one bullet line", () => {
    const lines = read("AGENTS.md").split("\n");
    expect(lines).toContain(TIME_LINE);
    expect(lines).toContain(AUTHORITY_LINE);
    expect(lines.filter((line) => line.includes("eslint.config.mjs"))).toEqual([
      AUTHORITY_LINE,
      TIME_LINE,
    ]);
  });
});
