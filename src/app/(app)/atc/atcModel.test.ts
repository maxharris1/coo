import { describe, expect, it } from "vitest";
import { headsWest } from "@/components/MapView";
import { positionAt } from "@/lib/flight/engine";
import { jobLegs, legAt } from "@/lib/game/jobDest";
import { birdKey, loftKey, placeBird } from "./atcModel";
import { DEPART, FLIGHT, JOB, VIEW } from "./fixtures.testkit";

describe("placeBird (ac-4)", () => {
  it("places a flight with positionAt on its plan at the given time", () => {
    const at = DEPART + 2 * 60 * 60 * 1000;
    const p = positionAt(FLIGHT.plan, FLIGHT.from, FLIGHT.to, at);
    expect(placeBird(FLIGHT, at)).toEqual({
      lat: p.lat,
      lon: p.lon,
      west: true,
    });
  });

  it("moves a flight as time passes", () => {
    const a = placeBird(FLIGHT, DEPART + 60 * 60 * 1000);
    const b = placeBird(FLIGHT, DEPART + 2 * 60 * 60 * 1000);
    expect(b.lon).toBeLessThan(a.lon);
  });

  it.each([
    ["out", 10 * 60 * 1000],
    ["back", 50 * 60 * 1000],
  ])("places a job on its %s leg with legAt and positionAt", (dir, after) => {
    const at = JOB.startedAt + after;
    const leg = legAt(
      jobLegs(JOB.loft, JOB.dest, JOB.startedAt, JOB.endsAt),
      at,
    );
    expect(leg.dir).toBe(dir);
    const p = positionAt(leg.plan, leg.from, leg.to, at);
    expect(placeBird(JOB, at)).toEqual({
      lat: p.lat,
      lon: p.lon,
      west: headsWest(leg.from, leg.to),
    });
  });

  it("flips a job bird when it turns for home", () => {
    expect(placeBird(JOB, JOB.startedAt + 1).west).toBe(false);
    expect(placeBird(JOB, JOB.endsAt - 1).west).toBe(true);
  });
});

describe("marker keys", () => {
  it("gives every loft and bird its own key", () => {
    const keys = [...VIEW.lofts.map(loftKey), ...VIEW.birds.map(birdKey)];
    expect(new Set(keys).size).toBe(keys.length);
  });
});
