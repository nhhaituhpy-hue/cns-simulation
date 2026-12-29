// @vitest-environment node
import { expect, it } from "vitest";
import { transition } from "@/modules/operations/vhf/engine";
import {
  gradeScenario, makePayload, parseVhfBrief, parseVhfScenarioDefinition, replayScenario,
  samples, scenarioBrief, startScenario, step, type VhfScenarioDefinition,
} from "@/modules/operations/vhf/scenario";
import { evaluateScenarioExamResult } from "@/lib/scenario-exams/evaluation";

const legacy = samples[2];
const rack: VhfScenarioDefinition = { ...legacy, allowedPanels: ["rack"] };
const run = crypto.randomUUID();
const change = { type: "set", source: "mdt", key: "rssiThreshold", value: 10 } as const;

it("keeps the opt-in list in the exam brief and rejects malformed lists without changing old snapshots", () => {
  expect(parseVhfScenarioDefinition(rack)).toEqual(rack);
  const brief = scenarioBrief(rack);
  expect(parseVhfBrief(brief)?.allowedPanels).toEqual(["rack"]);
  expect(brief).not.toHaveProperty("steps");
  expect(scenarioBrief(legacy)).not.toHaveProperty("allowedPanels");
  expect(startScenario(legacy, run)).not.toHaveProperty("allowedPanels");
  expect(startScenario(brief, run).allowedPanels).toEqual(["rack"]);
  for (const allowedPanels of [[], null, "rack", ["front"], ["rack", "rack"], ["rack", "trainer"]]) {
    expect(parseVhfBrief({ ...brief, allowedPanels })).toBeNull();
    expect(parseVhfScenarioDefinition({ ...rack, allowedPanels })).toBeNull();
  }
});

it("refuses a forbidden workstation in the engine, draft replay, practice and exam, even with a valid legacy journal", () => {
  const mdt = transition(startScenario(legacy, run), change);
  expect(gradeScenario(legacy, mdt).solved).toBe(true);
  expect(transition(startScenario(rack, run), change).values.rssiThreshold).toBe(35);
  expect(replayScenario(scenarioBrief(rack), makePayload(mdt))).toBeNull();
  expect(gradeScenario(rack, mdt).score).toBe(0);
  expect(evaluateScenarioExamResult("vhf", rack, makePayload(mdt)).status).toBe("UNVERIFIED");
  const local = transition(startScenario(rack, run), { ...change, source: "front" });
  const saved = transition(local, { type: "tick", source: "system", ms: 61000 });
  expect(evaluateScenarioExamResult("vhf", rack, makePayload(saved)).score).toBe(100);
  for (const source of ["rcms", "rear", "diagram", "mdt"] as const) {
    const extra = transition(saved, { type: "inspect", source, key: "pa" });
    expect(extra.events.at(-1)).toMatchObject({ accepted: false, reason: "workstation-lock" });
    expect(replayScenario(rack, makePayload(extra))).toBeNull();
  }
});

it("requires distinct RRC/VCS provenance only for opted-in exercises", () => {
  const base = { ...legacy, values: {}, steps: [step("press", "rrc"), step("release", "rrc")] };
  const press = { source: "rrc", type: "press", unit: "tx" } as const;
  const old = transition(startScenario(base, run), press);
  expect(replayScenario(base, makePayload(old))).toEqual(old);
  for (const operatorPanel of ["rrc", "vcs"] as const) {
    const d = { ...base, allowedPanels: [operatorPanel] };
    const other = { ...base, allowedPanels: [operatorPanel === "rrc" ? "vcs" : "rrc"] as const };
    const active = transition(startScenario(d, run), { ...press, operatorPanel });
    const released = transition(active, { ...press, type: "release", operatorPanel });
    const evidence = makePayload(released);
    expect(gradeScenario(d, released).solved).toBe(true);
    expect(replayScenario(d, evidence)).toEqual(released);
    expect(replayScenario(other, evidence)).toBeNull();
    expect(replayScenario(base, evidence)).toBeNull();
    expect(replayScenario(d, makePayload(old))).toBeNull();
    expect(transition(startScenario(other, run), { ...press, operatorPanel }).held.rrc).toBeUndefined();
    expect(transition(startScenario(rack, run), { ...change, source: "front", operatorPanel }).values.rssiThreshold).toBe(35);
  }
});

it("rejects criteria with no assigned workstation and only names usable workstations in guidance", () => {
  expect(parseVhfScenarioDefinition({ ...legacy, allowedPanels: ["diagram", "rrc", "vcs", "rear"] })).toBeNull();
  expect(parseVhfScenarioDefinition({ ...samples[5], allowedPanels: ["rack"] })).toBeNull();
  expect(parseVhfScenarioDefinition({ ...samples[5], allowedPanels: ["rear"] })).not.toBeNull();
  expect(parseVhfScenarioDefinition({ ...samples[3], allowedPanels: ["rcms"] })).toBeNull();
  expect(parseVhfScenarioDefinition({ ...legacy, values: { rxLevel: "Operator" }, allowed: [...legacy.allowed, "access"], allowedPanels: ["mdt"] })).toBeNull();
  const check = (d: VhfScenarioDefinition) => {
    expect(parseVhfScenarioDefinition(d)).not.toBeNull();
    return gradeScenario(d, startScenario(d, run)).checks;
  };
  expect(check({ ...samples[3], allowedPanels: ["rack"] })[2].labelEn).toContain("Front panel");
  expect(check({ ...samples[7], allowedPanels: ["rack", "vcs"] })[2].label).toContain("VCS");
  expect(check({ ...samples[7], allowedPanels: ["rack", "vcs"] })[3].labelEn).not.toContain("RRC");
  expect(check({ ...legacy, allowedPanels: ["mdt"] })[0].labelEn).toMatch(/^MDT .*RSSI SQ level/);
});

it("does not let an allowed desk claim controls it does not expose", () => {
  const d: VhfScenarioDefinition = { ...samples[3], allowedPanels: ["rack", "mdt", "rrc", "rear"] };
  const start = startScenario(d, run);
  for (const command of [
    { type: "set", key: "txLow", value: true, source: "rrc", operatorPanel: "rrc" },
    { type: "ack", key: "highSwr", source: "mdt" },
    { type: "press", source: "rear" },
  ] as const) {
    const attempt = transition(start, command);
    expect(attempt.events[0].accepted).toBe(false);
    expect(replayScenario(d, makePayload(attempt))).toBeNull();
  }
});

it("preserves the original guide but never directs an offline rack-only task to an unassigned rear panel", () => {
  const offline = { ...samples[6], steps: [step("press", "offline"), step("release", "front")] };
  const d: VhfScenarioDefinition = { ...offline, allowedPanels: ["rack"] };
  expect(gradeScenario(offline, startScenario(offline, run)).checks[0].labelEn).toContain("Disconnect");
  expect(gradeScenario(d, startScenario(d, run)).checks[0].labelEn).not.toContain("Disconnect");
  expect(parseVhfScenarioDefinition({ ...d, connections: {} })).toBeNull();
});
