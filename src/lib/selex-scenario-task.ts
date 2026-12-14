import type { ScenarioParametersModuleId } from "./scenario-parameters";

/** Only describe the task, never the diagnostic conclusion or expected occurrence. */
export function selexScenarioTask(moduleId: ScenarioParametersModuleId, requiresHardware: boolean) {
  if (moduleId !== "dvor-1150" && moduleId !== "dvor-1150a" && moduleId !== "dme-1119a") return null;
  return requiresHardware
    ? "Kiểm tra trên PMDT, sau đó chọn đúng khối/card và vị trí trên sơ đồ."
    : "Chỉ xử lý trên PMDT, sau đó nộp bài.";
}
