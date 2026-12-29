import type { SimulatorModuleDefinition } from "@/modules/core/types";

export const VHF_SOFTWARE_MODULE = {
  id: "vhf",
  category: "operations-software",
  status: "available",
  trainingStatus: "available",
  reviewStatus: "available",
  name: "VHF Jotron TR7750",
  shortName: "VHF",
  description: "Mô phỏng khai thác và bảo dưỡng Jotron TR7750.",
  routes: {
    admin: "/admin/software/vhf",
    student: "/student/software/vhf",
    simulator: "/simulator/software/vhf",
    blockDiagram: "/simulator/software/vhf/block-diagram",
    authoring: "/authoring/vhf",
    review: "/review/vhf",
  },
} as const satisfies SimulatorModuleDefinition<"vhf">;
