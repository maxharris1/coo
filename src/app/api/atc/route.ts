import { jsonRoute } from "@/server/http";
import { atcGet } from "./get";

export const GET = atcGet(jsonRoute);
