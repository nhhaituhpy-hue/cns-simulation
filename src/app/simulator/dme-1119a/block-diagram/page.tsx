import type { Metadata } from "next";
import Link from "next/link";
import { Dme1119aBlockDiagram } from "@/modules/devices/dme-1119a/dme-1119a-block-diagram";

export const metadata: Metadata = {
  title: "Sơ đồ khối DME 1119A",
  description: "Khám phá sơ đồ nguyên lý Dual High Power, cabinet Front/Rear và dữ liệu bảo dưỡng của Model 1119A DME.",
};

export default function Dme1119aBlockDiagramPage() {
  return <>
    <nav aria-label="DME 1119A" className="px-4 py-2 text-sm">
      <Link href="/simulator/dme-1119a" className="underline">Về PMDT DME 1119A</Link>
    </nav>
    <Dme1119aBlockDiagram />
  </>;
}
