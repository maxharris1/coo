import { config } from "@/lib/config";

const HANDLES: readonly string[] = config.admins.handles;

export function isAdmin(profile: { handle: string }): boolean {
  return HANDLES.includes(profile.handle);
}
