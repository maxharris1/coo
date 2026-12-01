import vectors from "../../../../reference/flight-engine/vectors.json";
import type { FlightPlan } from "@/lib/flight/engine";
import type { AtcFlight, AtcJob, AtcView } from "@/server/services/atc/get";

const overnight = vectors.vectors.find((v) => v.name === "chicago-overnight")!;
const bird = { id: "b1", name: "Pip", look: "classic", gear: [] };

export const FLIGHT: AtcFlight = {
  kind: "flight",
  id: "f1",
  leg: "delivery",
  bird,
  from: overnight.input.from,
  to: overnight.input.to,
  plan: overnight.plan as FlightPlan,
  arriveAt: overnight.plan.arriveAtMs,
  sender: "max_8714",
  receiver: "rosa",
};

export const DEPART = overnight.input.departAtMs;

export const JOB: AtcJob = {
  kind: "job",
  id: "j1",
  bird: { ...bird, id: "b2", name: "Dot" },
  loft: { lat: 40.73, lon: -73.99 },
  dest: { lat: 40.75, lon: -73.9 },
  startedAt: DEPART,
  endsAt: DEPART + 60 * 60 * 1000,
  owner: "max_8714",
};

export const VIEW: AtcView = {
  lofts: [
    { id: "p1", handle: "max_8714", lat: 40.73, lon: -73.99 },
    { id: "p2", handle: "rosa", lat: 41.88, lon: -87.63 },
  ],
  birds: [FLIGHT, JOB],
};
