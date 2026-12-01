import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AtcPage from "./page";

const { requireUser, notFound } = vi.hoisted(() => ({
  requireUser: vi.fn(),
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));
vi.mock("@/server/auth", () => ({ requireUser }));
vi.mock("next/navigation", () => ({ notFound }));
vi.mock("./AtcMap", () => ({ AtcMap: () => null }));

beforeEach(() => {
  requireUser.mockReset();
  notFound.mockClear();
});

const visit = (profile: object | null) => {
  requireUser.mockResolvedValue({ userId: "u1", profile });
  return AtcPage();
};

describe("/atc gate (ac-1)", () => {
  it("answers 404 to a signed-in user with no profile", async () => {
    await expect(visit(null)).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("answers 404 to a signed-in non-admin", async () => {
    await expect(visit({ handle: "rosa" })).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("renders the map for an admin", async () => {
    await expect(visit({ handle: "max_8714" })).resolves.toBeTruthy();
    expect(notFound).not.toHaveBeenCalled();
  });
});

const SRC = join(__dirname, "../../..");

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

describe("/atc is never linked (ac-1)", () => {
  it("has no link to /atc anywhere in the app", () => {
    const linking = files(SRC)
      .filter((f) => !relative(SRC, f).startsWith("app/(app)/atc/"))
      .filter((f) =>
        /href=\{?["'`]\/atc\b|push\(["'`]\/atc\b/.test(readFileSync(f, "utf8")),
      )
      .map((f) => relative(SRC, f));
    expect(linking).toEqual([]);
  });
});
