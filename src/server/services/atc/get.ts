import type { FlightPlan } from "@/lib/flight/engine";
import { activeLoft, snap } from "@/lib/game/privacy";
import { isAdmin } from "@/server/admin";
import type { OnboardedCaller } from "@/server/auth";
import type { Deps } from "@/server/deps";
import { AppError } from "@/server/errors";
import type { BirdLite } from "@/server/services/flights/shape";
import {
  LOFT_COLUMNS,
  loftsOf,
  type LoftColumns,
} from "@/server/services/friends";

type AtcPoint = { lat: number; lon: number };

export type AtcLoft = { id: string; handle: string; lat: number; lon: number };
export type AtcFlight = {
  kind: "flight";
  id: string;
  leg: "delivery" | "return";
  bird: BirdLite;
  from: AtcPoint;
  to: AtcPoint;
  plan: FlightPlan;
  arriveAt: number;
  sender: string | null;
  receiver: string | null;
};
export type AtcJob = {
  kind: "job";
  id: string;
  bird: BirdLite;
  loft: AtcPoint;
  dest: AtcPoint;
  startedAt: number;
  endsAt: number;
  owner: string;
};
export type AtcBird = AtcFlight | AtcJob;
export type AtcView = { lofts: AtcLoft[]; birds: AtcBird[] };

type ProfileRow = LoftColumns & { id: string; handle: string };

type BirdColumns = {
  bird_id: string;
  bird_name: string;
  bird_look: string;
  bird_gear: string[];
};

type FlightRow = BirdColumns & {
  id: string;
  kind: AtcFlight["leg"];
  from_lat: number;
  from_lon: number;
  to_lat: number;
  to_lon: number;
  plan: FlightPlan;
  arrive_at: Date | null;
  owner_handle: string;
  counterpart_handle: string | null;
  guest_name: string | null;
};

type JobRow = BirdColumns &
  LoftColumns & {
    id: string;
    started_at: Date;
    ends_at: Date;
    dest_lat: number;
    dest_lon: number;
    owner_handle: string;
  };

const BIRD_SELECT =
  "b.id as bird_id, b.name as bird_name, b.look as bird_look, b.gear as bird_gear";

function birdOf(r: BirdColumns): BirdLite {
  return {
    id: r.bird_id,
    name: r.bird_name,
    look: r.bird_look,
    gear: r.bird_gear,
  };
}

function toFlight(r: FlightRow): AtcFlight {
  const other = r.counterpart_handle ?? r.guest_name;
  const [sender, receiver] =
    r.kind === "delivery" ? [r.owner_handle, other] : [other, r.owner_handle];
  return {
    kind: "flight",
    id: r.id,
    leg: r.kind,
    bird: birdOf(r),
    from: snap(r.from_lat, r.from_lon),
    to: snap(r.to_lat, r.to_lon),
    plan: r.plan,
    arriveAt: r.arrive_at?.getTime() ?? r.plan.arriveAtMs,
    sender,
    receiver,
  };
}

function toJob(r: JobRow): AtcJob[] {
  const loft = activeLoft(loftsOf(r));
  if (!loft) return [];
  return [
    {
      kind: "job",
      id: r.id,
      bird: birdOf(r),
      loft: snap(loft.roost.lat, loft.roost.lon),
      dest: snap(r.dest_lat, r.dest_lon),
      startedAt: r.started_at.getTime(),
      endsAt: r.ends_at.getTime(),
      owner: r.owner_handle,
    },
  ];
}

export async function getAtc(
  deps: Deps,
  caller: OnboardedCaller,
): Promise<AtcView> {
  if (!isAdmin(caller.profile)) throw new AppError("not_found", "Not found");
  const [profiles, flights, jobs] = await Promise.all([
    deps.db.query<ProfileRow>(
      `select id, handle, ${LOFT_COLUMNS.join(", ")} from profiles order by handle`,
    ),
    deps.db.query<FlightRow>(
      `select f.id, f.kind, f.from_lat, f.from_lon, f.to_lat, f.to_lon,
         f.plan, f.arrive_at, ${BIRD_SELECT},
         o.handle as owner_handle, c.handle as counterpart_handle,
         g.recipient_name as guest_name
       from flights f
       join birds b on b.id = f.bird_id
       join profiles o on o.id = f.owner_id
       left join profiles c on c.id = f.counterpart_id
       left join guest_links g on g.id = f.guest_link_id
       where f.status = 'flying' and f.plan is not null
       order by f.id`,
    ),
    deps.db.query<JobRow>(
      `select j.id, j.started_at, j.ends_at, j.dest_lat, j.dest_lon, ${BIRD_SELECT},
         p.handle as owner_handle, ${LOFT_COLUMNS.map((c) => `p.${c}`).join(", ")}
       from jobs j
       join birds b on b.id = j.bird_id
       join profiles p on p.id = j.user_id
       where j.status = 'running' and j.dest_lat is not null
       order by j.id`,
    ),
  ]);
  const lofts = profiles.flatMap((r) => {
    const loft = activeLoft(loftsOf(r));
    return loft
      ? [
          {
            id: r.id,
            handle: r.handle,
            ...snap(loft.roost.lat, loft.roost.lon),
          },
        ]
      : [];
  });
  return {
    lofts,
    birds: [...flights.map(toFlight), ...jobs.flatMap(toJob)],
  };
}
