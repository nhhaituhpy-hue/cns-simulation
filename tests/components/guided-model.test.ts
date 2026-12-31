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
it.each(SCENARIO_PARAMETERS_MODULES.filter((m) => m.moduleId !== "ads-b" && m.moduleId !== "vhf" && m.moduleId !== "vsat"))(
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

it("previews DME faults from the device and flags scenarios without physical symptoms", () => {
  const monitor = resolveGuide(startGuide("dme-1119a", undefined, "monitor-1-lru"));
  expect(monitor.preview.notes.join(" ")).toContain("Fault isolated: Monitor 1");
  const rms = resolveGuide(startGuide("dme-1119a", undefined, "rms-processor-lru"));
  expect(rms.preview.notes.join(" ")).toContain("chưa có lỗi vật lý");
});

it("does not mistake the DVOR 220 default Bypass for an authored failure", () => {
  const g = startGuide("dvor-220");
  g.changes = { name: "Tình huống trống", description: "Kiểm tra trạm." };
  expect(() => resolveGuide(g)).toThrow(/đã đạt|sự cố/);
});

it("keeps the DME 320 power recovery requirement after copying a template, without treating Bypass as a fault", () => {
  const g = startGuide("dme-320", undefined, "low-power");
  const { definition } = resolveGuide(g);
  expect(definition).toMatchObject({ successCriteria: { requireMainPowerRecovery: true } });
  g.changes["configuration.transmitters.tx1.outputPowerPercent"] = 100;
  expect(() => resolveGuide(g)).toThrow(/đã đạt ngay/);
});

it("edits an old DME 320 exercise without silently adding new grading requirements", () => {
  const d = createTemplateDefinition("dme-320", "low-power");
  if (!("successCriteria" in d && "requireMainPowerRecovery" in d.successCriteria)) throw Error("Expected DME 320");
  delete d.successCriteria.requireMainPowerRecovery;
  const edit = startGuide("dme-320", d);
  edit.changes.name = "Legacy DME";
  expect(resolveGuide(edit).definition).toStrictEqual({ ...d, name: "Legacy DME" });
  edit.changes["successCriteria.requireMainPowerRecovery"] = true;
  expect(resolveGuide(edit).definition).toMatchObject({ successCriteria: { requireMainPowerRecovery: true } });
});

it("never places a preset assembly answer in the native or guided brief", () => {
  for (const moduleId of ["dvor-1150", "dvor-1150a", "dme-1119a"] as const) {
    for (const item of examples(moduleId)) {
      const original = createTemplateDefinition(moduleId, item.templateId);
      if (!("diagnosis" in original) || !original.diagnosis) continue;
      const guide = startGuide(moduleId, undefined, item.templateId);
      for (const target of original.diagnosis.expectedHardware) {
        if (!target.assemblyId) continue;
        expect([original.name, original.description, guide.changes.name, guide.changes.description].join(" ")).not.toContain(target.assemblyId);
      }
    }
  }
});
