import { AdsbStudentDashboard } from "@/modules/devices/adsb";

export default function AdsbStudentDashboardPage() {
  return (
    <div className="cns-grid-canvas">
      <div className="mx-auto w-full max-w-[1280px] px-4 py-8 sm:px-6 lg:px-8 space-y-6">
        <AdsbStudentDashboard />
      </div>
    </div>
  );
}
