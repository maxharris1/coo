import type { createJsonRoute } from "@/server/http";
import { getAtc } from "@/server/services/atc/get";

export function atcGet(jsonRoute: ReturnType<typeof createJsonRoute>) {
  return jsonRoute("onboarded", {}, ({ deps, caller }) => getAtc(deps, caller));
}
