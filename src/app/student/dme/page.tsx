import { BackControl } from "@/components/ui/back-control";
import { Dme1119aStudentDashboard } from "@/modules/devices/dme-1119a";

export default function DmeStudentDashboardPage() {
  return (
    <div className="cns-grid-canvas w-full max-w-none px-4 py-3 sm:px-6 lg:px-8 lg:py-4 xl:px-10 2xl:px-12">
      <div className="mb-5"><BackControl href="/review" /></div>
      <Dme1119aStudentDashboard />
    </div>
  );
}
