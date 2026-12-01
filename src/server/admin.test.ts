import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { config } from "@/lib/config";
import { isAdmin } from "./admin";

const FILE = JSON.parse(
  readFileSync(join(__dirname, "../../config/admins.json"), "utf8"),
);

describe("isAdmin", () => {
  it("is true for a handle on the allowlist", () => {
    expect(isAdmin({ handle: "max_8714" })).toBe(true);
  });

  it("is false for handles off the allowlist", () => {
    expect(isAdmin({ handle: "rosa" })).toBe(false);
    expect(isAdmin({ handle: "max" })).toBe(false);
  });
});

describe("config/admins.json", () => {
  it("holds only a list of valid handles", () => {
    expect(Object.keys(FILE)).toEqual(["handles"]);
    expect(Array.isArray(FILE.handles)).toBe(true);
    for (const handle of FILE.handles)
      expect(handle).toMatch(/^[a-z0-9_]{2,20}$/);
  });

  it("is what config.admins exposes", () => {
    expect(config.admins).toEqual(FILE);
  });
});
