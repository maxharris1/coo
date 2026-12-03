import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "..", "..");
const read = (path: string) => readFileSync(join(ROOT, path), "utf8");

const review = (() => {
  const text = read("factory.md").replace(/\s+/g, " ");
  const start = text.indexOf("## Review");
  return text.slice(start, text.indexOf("## ", start + 3));
})();

describe("factory.md Review prose", () => {
  it("blocks on bugs the factory would hit, as the deployed user-impact bar does", () => {
    expect(review).toContain(
      "a bug a user or the factory would hit in normal operation on a path this PR changed",
    );
    expect(review).not.toMatch(/a bug a user would hit|user-hit bug/);
  });

  it("keeps variant blockers blocking while review.followup_from_round is unset", () => {
    expect(read("factory.md")).not.toMatch(/^\s*followup_from_round:/m);
    expect(review).not.toMatch(/variant/i);
  });

  it("names only checks the GitHub CI workflow runs as CI", () => {
    const ci = read(".github/workflows/ci.yml");
    const claims = review.match(/CI [^.]*\./g) ?? [];
    for (const script of ["build", "typecheck", "lint", "test", "e2e"]) {
      const claimed = claims.some((c) => c.includes(`npm run ${script}`));
      if (claimed) expect(ci).toContain(`npm run ${script}`);
    }
  });
});
