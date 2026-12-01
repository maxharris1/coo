import { notFound } from "next/navigation";
import { isAdmin } from "@/server/admin";
import { requireUser } from "@/server/auth";
import { AtcMap } from "./AtcMap";

export const dynamic = "force-dynamic";

export default async function AtcPage() {
  const { profile } = await requireUser();
  if (!profile || !isAdmin(profile)) notFound();
  return <AtcMap />;
}
