import type { Metadata } from "next";
import Link from "next/link";
import { Dme1119aPmdtLayout } from "@/modules/devices/dme-1119a";
import { getCurrentProfile } from "@/lib/auth/profile";

export const metadata: Metadata = { title: "DME 1119A PMDT Simulator" };

export default async function Dme1119aSimulatorPage() {
  const profile = await getCurrentProfile();
  return (
    <div className="pmdt-classic-page dme-pmdt-page">
      <Dme1119aPmdtLayout
        mode="preview"
        scenarioAuthoringEnabled={profile?.role === "admin"}
        sessionUserId={profile?.id ?? ""}
        diagramLink={<Link href="/simulator/dme-1119a/block-diagram" className="underline">Sơ đồ khối DME 1119A</Link>}
      />
    </div>
  );
}
