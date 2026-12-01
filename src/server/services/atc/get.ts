import { activeLoft, snap } from "@/lib/game/privacy";
import { isAdmin } from "@/server/admin";
import type { OnboardedCaller } from "@/server/auth";
import type { Deps } from "@/server/deps";
import { AppError } from "@/server/errors";
import {
  LOFT_COLUMNS,
  loftsOf,
  type LoftColumns,
} from "@/server/services/friends";

export type AtcLoft = { id: string; handle: string; lat: number; lon: number };
export type AtcView = { lofts: AtcLoft[]; birds: [] };

type AtcRow = LoftColumns & { id: string; handle: string };

export async function getAtc(
  deps: Deps,
  caller: OnboardedCaller,
): Promise<AtcView> {
  if (!isAdmin(caller.profile)) throw new AppError("not_found", "Not found");
  const rows = await deps.db.query<AtcRow>(
    `select id, handle, ${LOFT_COLUMNS.join(", ")} from profiles order by handle`,
  );
  const lofts = rows.flatMap((r) => {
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
  return { lofts, birds: [] };
}
