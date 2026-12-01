import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("./Atc.module.css", import.meta.url), "utf8");

describe("the ATC card clears the map attribution (docs/09-map.md)", () => {
  it("sets its bottom edge from the measured attribution corner", () => {
    const card = css.match(/\.card \{([^}]*)\}/)![1];
    expect(card).toMatch(/bottom:[^;]*var\(--atc-attribution/);
  });
});
