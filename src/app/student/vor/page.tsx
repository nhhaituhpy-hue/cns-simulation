import { BackControl } from "@/components/ui/back-control";
import { Dvor1150aStudentDashboard } from "@/modules/devices/dvor-1150a";

export default function VorStudentDashboardPage() {
  return (
    <div className="cns-grid-canvas w-full max-w-none px-4 py-3 sm:px-6 lg:px-8 lg:py-4 xl:px-10 2xl:px-12">
      <div className="mb-5"><BackControl href="/review" /></div>
      <Dvor1150aStudentDashboard />
    </div>
  );
}
