import { headsWest } from "@/components/MapView";
import { isDaylight, positionAt, type LatLon } from "@/lib/flight/engine";
import { jobLegs, legAt } from "@/lib/game/jobDest";
import type { AtcBird, AtcLoft } from "@/server/services/atc/get";

export type Placed = LatLon & { west: boolean };

export const loftKey = (loft: AtcLoft) => `loft:${loft.id}`;
export const birdKey = (bird: AtcBird) => `${bird.kind}:${bird.id}`;

export function placeBird(bird: AtcBird, nowMs: number): Placed {
  const { plan, from, to } =
    bird.kind === "flight"
      ? bird
      : legAt(
          jobLegs(bird.loft, bird.dest, bird.startedAt, bird.endsAt),
          nowMs,
        );
  const { lat, lon } = positionAt(plan, from, to, nowMs);
  return { lat, lon, west: headsWest(from, to) };
}

export function isNight(at: LatLon, nowMs: number): boolean {
  return !isDaylight(nowMs, at);
}
