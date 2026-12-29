import type { SimulatorModuleDefinition } from "@/modules/core/types";

export const VSAT_SOFTWARE_MODULE = {
  id: "vsat",
  category: "operations-software",
  status: "available",
  trainingStatus: "available",
  reviewStatus: "available",
  name: "VSAT TST / SCPC + TDM/TDMA",
  shortName: "VSAT",
  description: "Thực hành hai tuyến SCPC và TDM/TDMA tại trạm VSAT TST.",
  routes: {
    admin: "/admin/software/vsat",
    student: "/student/software/vsat",
    simulator: "/simulator/software/vsat",
    blockDiagram: "/simulator/software/vsat/block-diagram",
    authoring: "/authoring/vsat",
    review: "/review/vsat",
  },
} as const satisfies SimulatorModuleDefinition<"vsat">;
