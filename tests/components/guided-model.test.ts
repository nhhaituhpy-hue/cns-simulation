import { it, expect } from "vitest";
import {
  examples,
  startGuide,
  resolveGuide,
} from "@/components/scenario/guided-model";
import {
  getScenarioCapabilities,
  createTemplateDefinition,
} from "@/lib/ai/scenario-generation/capabilities";
import { SCENARIO_PARAMETERS_MODULES } from "@/lib/scenario-parameters";
it.each(SCENARIO_PARAMETERS_MODULES.filter((m) => m.moduleId !== "ads-b"))(
  "round-trips every built-in PMDT task without losing evidence or reusing identity for $moduleId",
  ({ moduleId }) => {
    const templates = examples(moduleId);
    expect(templates.map((x) => x.templateId)).toEqual(
      getScenarioCapabilities(moduleId).map((x) => x.templateId),
    );
    for (const t of templates) {
      const original = createTemplateDefinition(moduleId, t.templateId);
      const g = startGuide(moduleId, undefined, t.templateId);
      const { definition, preview } = resolveGuide(g);
      expect(definition.id).not.toBe(original.id);
      expect(preview.status).toBe("valid");
      if (!("successCriteria" in definition && "successCriteria" in original))
        throw Error("Expected PMDT");
      expect(definition.successCriteria).toEqual(original.successCriteria);
      if ("diagnosis" in original)
        expect(definition).toMatchObject({ diagnosis: original.diagnosis });
      const edit = startGuide(moduleId, definition);
      edit.changes.name = "Bản chỉnh sửa";
      const after = resolveGuide(edit);
      expect(after.definition).toEqual({
        ...definition,
        name: "Bản chỉnh sửa",
      });
    }
  },
  30000,
);
it("does not allow a PMDT task already solved at startup", () => {
  const g = startGuide("dvor-1150a");
  g.changes = { name: "Kiểm tra máy", description: "Kiểm tra và xử lý." };
  expect(() => resolveGuide(g)).toThrow(/đã đạt/);
});
