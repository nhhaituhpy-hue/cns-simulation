import { VsatSimulator } from "@/modules/operations/vsat/VsatSimulator";

export const metadata = { title: "Sơ đồ khối VSAT TST" };

export default function VsatBlockDiagramPage() {
  return <VsatSimulator initialPanel="diagram" />;
}
