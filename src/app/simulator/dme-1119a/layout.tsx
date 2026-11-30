import type { ReactNode } from "react";
import { getCurrentProfile } from "@/lib/auth/profile";
import { Dme1119aRouteSession } from "./route-session";

export default async function Dme1119aLayout({ children }: { children: ReactNode }) {
  const profile = await getCurrentProfile();
  return <Dme1119aRouteSession key={profile?.id} expectedOwner={profile?.id}>{children}</Dme1119aRouteSession>;
}
