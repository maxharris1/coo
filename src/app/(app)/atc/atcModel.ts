import { headsWest } from "@/components/MapView";
import { config } from "@/lib/config";
import { isDaylight, positionAt, type LatLon } from "@/lib/flight/engine";
import { fill, fuzzyWhen } from "@/lib/format";
import { jobLegs, legAt } from "@/lib/game/jobDest";
import type { AtcBird, AtcLoft, AtcView } from "@/server/services/atc/get";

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

export type AtcCard =
  | { kind: "bird"; name: string; route: string; eta: string }
  | { kind: "loft"; handle: string };

const COPY = config.copy.atc;

function routeOf(bird: AtcBird, nowMs: number): string {
  if (bird.kind === "job") {
    const { dir } = legAt(
      jobLegs(bird.loft, bird.dest, bird.startedAt, bird.endsAt),
      nowMs,
    );
    return fill(COPY.jobRoute[dir], { owner: bird.owner });
  }
  return fill(COPY.flightRoute, {
    sender: bird.sender ?? COPY.nobody,
    receiver: bird.receiver ?? COPY.nobody,
  });
}

export function cardFor(
  view: AtcView,
  key: string,
  nowMs: number,
  timeZone: string,
): AtcCard | null {
  const loft = view.lofts.find((l) => loftKey(l) === key);
  if (loft) {
    const handle = fill(COPY.loftHandle, { handle: loft.handle });
    return { kind: "loft", handle };
  }
  const bird = view.birds.find((b) => birdKey(b) === key);
  if (!bird) return null;
  const [template, atMs] =
    bird.kind === "flight"
      ? [COPY.flightEta, bird.arriveAt]
      : [COPY.jobEta, bird.endsAt];
  return {
    kind: "bird",
    name: bird.bird.name,
    route: routeOf(bird, nowMs),
    eta: fill(template, { when: fuzzyWhen(atMs, nowMs, timeZone) }),
  };
}

export const birdLabel = (bird: AtcBird, nowMs: number) =>
  fill(COPY.birdLabel, { name: bird.bird.name, route: routeOf(bird, nowMs) });
export const loftLabel = (handle: string) => fill(COPY.loftLabel, { handle });
