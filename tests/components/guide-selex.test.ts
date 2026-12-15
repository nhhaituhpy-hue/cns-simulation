import { expect, it } from "vitest";
import { createDvor1150PmdtStore } from "@/stores/dvor1150-pmdt-store";
import { createReferenceModulationScenario } from "@/lib/dvor1150/scenario";
import { SELEX_DVOR_TRAINING_ACCOUNTS } from "@/lib/simulator-training-accounts";
import { createVorPmdtStore } from "@/stores/vor-pmdt-store";
import { createDmePmdtStore } from "@/stores/dme-pmdt-store";
import { createDvor1150aConfigurationExercise, createAudioGeneratorTx1FaultScenario } from "@/lib/dvor1150a/scenario";
import { createDelayDriftDme1119aScenario, createRtc1LruFaultDme1119aScenario } from "@/lib/dme1119a/scenario";
import { dme1119aHardwareOccurrenceKey } from "@/modules/devices/dme-1119a/block-diagram-data";
import { guideDvor1150, guideDme1119a, guideDvor1150a } from "@/lib/scenarios/guide-selex";

const account = SELEX_DVOR_TRAINING_ACCOUNTS.find(a => a.securityLevel === 3)!;

it("uses the current attempt only, and waits for applied DVOR 1150 settings and release", () => {
  const get = createDvor1150PmdtStore().getState;
  const definition = createReferenceModulationScenario();
  definition.id = "fresh-practice";
  expect(get().initializeStudentScenario(definition)).toBe(true);
  const scope = get().scenario;
  const step = () => guideDvor1150(get(), scope);
  expect(guideDvor1150(get(), { ...scope, startedAt: "old" })).toBeNull();
  expect(step()?.text).toMatch(/đăng nhập/i);
  expect(get().login(account.userId, account.password)).toBe(true);
  for (const checkpoint of definition.diagnosis!.pmdtCheckpoints) {
    expect(step()?.id).toBe(`view:${checkpoint.viewId}`);
    get().openView("monitor-data", checkpoint.viewId, [checkpoint.label]);
  }
  const field = "transmitters.tx1.nominal.referenceModulation";
  expect(step()?.text).toMatch(/Transmitters.*Configuration.*Nominal.*30\s*%/);
  expect(get().configDirty).toBe(false);
  get().openView("tx-config", "tx-config-nominal", ["Transmitters", "Configuration"]);
  get().setConfigValue(field, 30);
  expect(step()?.id).toBe("config-apply");
  expect(get().applyConfigChanges()).toBe(true);
  expect(step()?.text).toMatch(/Monitor Bypass.*Off/);
  expect(get().setMonitorBypass("mon1", false)).toBe(true);
  expect(step()?.solved).toBe(true);
});

it("prioritizes the assigned 1150A exact value, not the station default", () => {
  const get = createVorPmdtStore().getState;
  const d = createDvor1150aConfigurationExercise();
  const fieldId = "transmitters.tx1.nominal.outputPower";
  d.successCriteria.configurationValues = [{ fieldId, value: 77 }];
  d.studentEditableFieldIds = [fieldId, "transmitters.tx2.nominal.outputPower"];
  expect(get().startReviewScenario(d)).toBe(true);
  const scope = get().scenario;
  const step = () => guideDvor1150a(get(), scope);
  expect(get().login(account.userId, account.password)).toBe(true);
  expect(step()?.text).toMatch(/TX1.*77 W/);
  get().openView("tx-config", "tx-config-nominal", [], "Nominal");
  get().setConfigValue(fieldId, 77, ["transmitters.tx2.nominal.outputPower"]);
  expect(step()?.id).toBe("config-apply");
  expect(get().applyConfigChanges()).toBe(true);
  expect(step()?.text).not.toContain("77 W");
  get().startReviewScenario(d);
  expect(step()).toBeNull();
});

it("does not reveal hardware at diagnostic start even if the 1150A action is accepted", () => {
  const get = createVorPmdtStore().getState;
  const d = createAudioGeneratorTx1FaultScenario();
  get().startReviewScenario(d);
  get().login(account.userId, account.password);
  for (const c of d.diagnosis!.pmdtCheckpoints) get().openView("diagnostics", c.viewId, [], c.label);
  expect(get().runDiagnostics("full")).toBe(true);
  const step = () => guideDvor1150a(get(), get().scenario);
  expect(step()?.id).toBe("wait:diagnostics");
  get().advanceMonitorTime(get().diagnosticState.duration);
  expect(step()?.id).toBe("hardware:open");
  get().setScenarioStage("hardware");
  expect(step()?.text).toContain("1A3A2");
});

function dme(d: ReturnType<typeof createDelayDriftDme1119aScenario>) {
  let now = Date.now();
  const get = createDmePmdtStore({ now: () => new Date(now) }).getState;
  expect(get().startReviewScenario(d)).toBe(true);
  const scope = get().scenario;
  const step = () => guideDme1119a(get(), scope);
  const a = get().data.securityAccounts.find(a => a.securityLevel === 3)!;
  expect(get().login(a.userId, a.password)).toBe(true);
  for (const c of d.diagnosis!.pmdtCheckpoints) {
    expect(step()?.id).toBe(`view:${c.viewId}`);
    get().openView("monitor-data", c.viewId, [], c.label);
  }
  return { get, step, advance: () => { now += 61000; get().refreshClock(); } };
}

it("derives delay correction from the effective fault and releases each required DME monitor separately", () => {
  const definition = createDelayDriftDme1119aScenario();
  definition.faultInjections = [{ id: "drift", kind: "reply-delay-drift", transmitter: "tx1", driftUs: -0.72 }];
  const { get, step } = dme(definition);
  expect(step()?.text).toMatch(/RTC Parameters.*Reply Delay Offset.*0.72 µs/);
  get().openView("tx-config", "tx-config-nominal", [], "Nominal");
  get().setParameterValue("txConfigNominal.rtcParameters.replyDelayOffset", 0.72);
  expect(step()?.id).toBe("config-apply");
  expect(get().applyConfigChanges()).toBe(true);
  expect(step()?.text).toMatch(/Integral Monitor Bypass.*Off/);
  get().setMonitorBypass("integral", false);
  expect(step()?.text).toMatch(/Standby Monitor Bypass.*Off/);
  get().setMonitorBypass("standby", false);
  expect(step()?.solved).toBe(true);
});

it("requires timed DME proof and guides exact hardware selection, including removing extras", () => {
  const definition = createRtc1LruFaultDme1119aScenario();
  const { get, step, advance } = dme(definition);
  expect(step()?.text).toContain("Run Full Diagnostics");
  get().runDiagnostics("full");
  expect(step()?.id).toBe("wait:diagnostics");
  advance();
  expect(step()?.id).toBe("hardware:open");
  get().setScenarioStage("hardware");
  expect(step()?.text).toContain("1A10");
  const key = dme1119aHardwareOccurrenceKey(definition.diagnosis!.expectedHardware[0]);
  get().toggleScenarioHardware("extra");
  get().toggleScenarioHardware(key);
  expect(step()?.text).toMatch(/Bỏ chọn/);
  get().toggleScenarioHardware("extra");
  expect(step()?.solved).not.toBe(true);
  expect(step()?.text).toMatch(/Nhập lý do/);
  get().setScenarioHardwareReasoning("RTC test");
  expect(step()?.text).toContain("Hoàn thành kịch bản");
  get().setScenarioStage("complete");
  expect(step()?.solved).toBe(true);
});

it("does not promote a cancelled 1150A diagnostic to the hardware step", () => {
  const get = createVorPmdtStore().getState;
  const d = createAudioGeneratorTx1FaultScenario();
  get().startReviewScenario(d);
  get().login(account.userId, account.password);
  for (const c of d.diagnosis!.pmdtCheckpoints) get().openView("diagnostics", c.viewId, [], c.label);
  expect(get().runDiagnostics("full")).toBe(true);
  get().cancelDiagnostics();
  expect(guideDvor1150a(get(), get().scenario)?.id).toBe("diagnostics-run-full");
});
