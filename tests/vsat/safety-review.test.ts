import { expect, it } from "vitest";
import { bootMs, snapshot, transition, type State } from "@/modules/operations/vsat/engine";
import {
  gradeScenario,
  makePayload,
  parseVsatScenarioDefinition,
  replayScenario,
  samples,
  scenarioBrief,
  solveSample,
  startScenario,
  type VsatScenarioDefinition,
} from "@/modules/operations/vsat/scenario";

function grade(d: VsatScenarioDefinition, state: State) {
  const evidence = JSON.parse(JSON.stringify(makePayload(state)));
  const replay = replayScenario(scenarioBrief(d), evidence, state.runId);
  expect(replay).toEqual(state);
  return gradeScenario(d, replay!);
}

it("retains a boot-time RF violation even when the next command immediately restores gain", () => {
  const d: VsatScenarioDefinition = {
    ...samples.find((s) => s.id === "vsat-tst-carrier")!,
    values: {},
    connections: { cdmPower: false },
    allowed: ["cdmPower", "gain"],
    steps: [
      { kind: "connect", key: "cdmPower", value: true },
      { kind: "inspect", key: "service", value: true },
    ],
  };
  expect(parseVsatScenarioDefinition(d)).toEqual(d);
  let s = startScenario(d, "boot");
  s = transition(s, { type: "access", source: "web", key: "buc", value: "control" });
  s = transition(s, { type: "set", source: "web", key: "gain", value: 70 });
  s = transition(s, { type: "connect", source: "rear", key: "cdmPower", value: true });
  const starting = transition(s, { type: "tick", source: "system", ms: bootMs - 1 });
  expect(grade(d, starting).checks.find((c) => c.id === "safety")?.passed).toBe(true);
  const ready = transition(starting, { type: "tick", source: "system", ms: 1 });
  expect(grade(d, ready).checks.find((c) => c.id === "safety")?.passed).toBe(false);
  s = transition(s, { type: "tick", source: "system", ms: 4000 });
  expect(snapshot(s).txPower).toBe(44);
  // No subsequent event: the last payload clock advance must count too.
  expect(grade(d, s).checks.find((c) => c.id === "safety")?.passed).toBe(false);
  s = transition(s, { type: "set", source: "web", key: "gain", value: 60 });
  s = transition(s, { type: "inspect", source: "diagram", key: "service" });
  expect(s.history.some((a) => a.id === "overdrive")).toBe(true);
  expect(grade(d, s).checks.filter((c) => !c.passed).map((c) => c.id)).toEqual(["safety"]);
  s = transition(s, { type: "access", source: "nms", key: "nms", value: "control" });
  s = transition(s, { type: "clear", source: "nms", key: "overdrive" });
  expect(s.history.some((a) => a.id === "overdrive")).toBe(false);
  expect(grade(d, s).checks.find((c) => c.id === "safety")?.passed).toBe(false);
});

it("does not penalize confirming an already enabled carrier after commissioning", () => {
  const d = samples.find((s) => s.id === "vsat-tst-carrier")!;
  const solved = solveSample(d, "commission");
  expect(grade(d, solved).score).toBe(100);
  const confirmed = transition(solved, {
    type: "set",
    source: "front",
    key: "carrier",
    value: true,
  });
  expect(confirmed.events.at(-1)).toMatchObject({ accepted: true, before: true, after: true });
  expect(grade(d, confirmed)).toMatchObject({ solved: true, score: 100 });
});

it("requires a fresh CEL save and verification after an unsaved LNB voltage change", () => {
  const power = samples.find((s) => s.id === "vsat-tst-power")!;
  const d = { ...power, allowed: [...power.allowed, "lnbVoltage"] };
  expect(parseVsatScenarioDefinition(d)).toEqual(d);
  let s = solveSample(d, "save");
  expect(grade(d, s).score).toBe(100);
  s = transition(s, { type: "set", source: "web", key: "lnbVoltage", value: 18 });
  expect(s.events.at(-1)).toMatchObject({ accepted: true, before: 13, after: 18 });
  expect(s.stored.lnbVoltage).toBe(13);
  const dirty = grade(d, s);
  expect(dirty.checks.find((c) => c.id === "action-4")?.passed).toBe(false);
  expect(dirty.checks.find((c) => c.id === "action-5")?.passed).toBe(false);
  s = transition(s, { type: "save", source: "web", key: "cel" });
  expect(s.stored.lnbVoltage).toBe(18);
  expect(grade(d, s).solved).toBe(false);
  s = transition(s, { type: "inspect", source: "diagram", key: "lan" });
  expect(grade(d, s)).toMatchObject({ solved: true, score: 100 });
});
