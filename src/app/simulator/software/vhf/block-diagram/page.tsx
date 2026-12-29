import { VhfSimulator } from "@/modules/operations/vhf/VhfSimulator";

export const metadata = { title: "Sơ đồ khối VHF Jotron TR7750" };

export default function VhfBlockDiagramPage() {
  return <VhfSimulator initialPanel="diagram" />;
}
