import { expect, it } from "vitest";
import * as training from "@/modules/operations/vsat/scenario";
import { transition } from "@/modules/operations/vsat/engine";
import { objects } from "@/modules/operations/vsat/objects";
import { portBanks } from "@/modules/operations/vsat/rack-ports";

it("projects a closed candidate brief without answer, targets or instructor notes", () => {
  const d = training.samples[0];
  const brief = training.scenarioBrief(d);
  expect(Object.keys(brief).sort()).toEqual(
    [
      "schemaVersion",
      "moduleId",
      "id",
      "name",
      "title",
      "titleEn",
      "description",
      "descriptionEn",
      "difficulty",
      "chain",
      "allowed",
      "values",
      "connections",
      "faults",
      "timeLimitSeconds",
    ].sort(),
  );
  expect(training.parseVsatBrief(brief)).toEqual(brief);
  expect(training.parseVsatBrief(d)).toBeNull();
});

it("covers each TST training task once with bilingual public text and an ordered path", () => {
  const slugs = [
    "carrier",
    "rain",
    "pointing",
    "hot",
    "lnb",
    "e1",
    "sync",
    "qos",
    "snmp",
    "backup",
    "star",
    "power",
  ];
  expect(training.samples.map((x) => x.id)).toEqual(slugs.map((k) => `vsat-tst-${k}`));
  for (const d of training.samples) {
    expect(d.title).not.toEqual(d.titleEn);
    expect(d.description).not.toEqual(d.descriptionEn);
    expect(d.steps.length).toBeGreaterThan(1);
    expect(d.reference).toContain("PDF");
  }
});

it("rejects out-of-catalog, inconsistent, open or ambiguous authoring data", () => {
  for (const d of training.samples) expect(training.parseVsatScenarioDefinition(d), d.id).toEqual(d);
  const d = training.samples[0];
  for (const bad of [
    { name: "alias" },
    { extra: true },
    { chain: "x" },
    { timeLimitSeconds: 0 },
    { titleEn: " " },
    { schemaVersion: 2 },
    { values: { txFreq: 99999 } },
    { values: { rain: "yes" } },
    { faults: { fake: true } },
    { connections: { ac: 1 } },
    { allowed: ["rain"] },
    { allowed: [] },
    { steps: [] },
    { steps: [{ ...d.steps[0], score: 100 }] },
    { steps: [{ kind: "inspect", key: "fake", value: true }] },
    { steps: [{ kind: "set", key: "txFreq", value: 99999 }] },
    { targets: { ...d.targets, maxLoss: 101 } },
    { targets: { ...d.targets, burst: true } },
  ]) {
    expect(training.parseVsatScenarioDefinition({ ...d, ...bad }), JSON.stringify(bad)).toBeNull();
  }
  expect(training.parseVsatBrief({ ...training.scenarioBrief(d), allowed: ["rain"] })).toBeNull();
});

it("gives a specific bilingual action for every ordered step and target", () => {
  for (const d of training.samples) {
    for (const step of d.steps) {
      const vi = training.stepLabel(step, "vi");
      const en = training.stepLabel(step, "en");
      expect(vi).not.toEqual(en);
      expect(vi + en).not.toContain("undefined");
    }
    expect(training.targetLabel(d.targets, "vi")).toContain("kb/s");
    expect(training.targetLabel(d.targets, "en")).toContain("dB");
  }
});

const runId = "c4eeee28-8215-4dc9-8a15-c47577df48c8";
it("replays native event and clock evidence from a frozen brief with JSONB key order and refuses tampering", () => {
  const d = training.samples[0];
  const b = training.scenarioBrief(d);
  let state = transition(training.startScenario(d, runId), {
    type: "inspect",
    source: "diagram",
    key: "cdm",
  });
  state = transition(state, { type: "tick", source: "system", ms: 500 });
  state = transition(state, { type: "set", source: "front", key: "txFreq", value: 1200 });
  const p = training.makePayload(state);
  expect(p.events).toHaveLength(2);
  const json = JSON.parse(
    JSON.stringify(p, (_, v) =>
      training.record(v) ? Object.fromEntries(Object.entries(v).reverse()) : v,
    ),
  );
  expect(training.replayScenario(b, json, runId)).toEqual(state);
  expect(training.replayScenario(b, p, "wrong-run")).toBeNull();
  const event = p.events[1];
  for (const edit of [
    { value: 12 },
    { seq: 8 },
    { at: 501 },
    { runId: "other" },
    { scenarioId: "other" },
    { reason: "tampered" },
    { accepted: false },
    { before: 999 },
    { after: 42 },
    { command: { ...event.command, token: "bad" } },
    { command: { ...event.command, source: "trainer" } },
  ]) {
    expect(
      training.replayScenario(d, { ...p, events: [p.events[0], { ...event, ...edit }] }),
      JSON.stringify(edit),
    ).toBeNull();
  }
  for (const edit of [
    { state },
    { score: 100 },
    { scenarioId: "other" },
    { events: [event] },
    { now: 499 },
    { now: Infinity },
    { events: Array(10001).fill(event) },
  ])
    expect(training.replayScenario(b, { ...p, ...edit })).toBeNull();
});

it("requires safe commissioning evidence and a working link within simulated time, not an asserted final state", () => {
  const d = training.samples[0];
  const first = training.startScenario(d, runId);
  const done = training.solveSample(d, runId);
  expect(training.gradeScenario(d, done)).toMatchObject({ solved: true, score: 100 });
  expect(training.gradeScenario(d, { ...done, events: [] })).toMatchObject({ solved: false, score: 0 });
  const late = transition(done, { type: "tick", source: "system", ms: d.timeLimitSeconds * 1000 + 1 });
  expect(training.gradeScenario(d, late).checks.find((c) => c.id === "time")?.passed).toBe(false);
  const early = transition(first, { type: "set", source: "front", key: "carrier", value: true });
  const off = transition(early, { type: "set", source: "front", key: "carrier", value: false });
  const recovered = done.events.reduce((s, e) => transition(s, e.command), off);
  expect(recovered.values).toEqual(done.values);
  expect(training.gradeScenario(d, recovered).checks.find((c) => c.id === "safety")?.passed).toBe(false);
  const undone = transition(done, { type: "set", source: "front", key: "txFreq", value: 1210 });
  expect(training.gradeScenario(d, undone).solved).toBe(false);
  expect(training.gradeScenario(d, undone).checks.find((c) => c.id === "link")?.passed).toBe(false);
  expect(training.gradeScenario(d, { ...done, events: done.events.slice(1) }).score).toBe(0);
});

it.each(training.samples)(
  "solves and replays $id under a new run without trusting stored state",
  (d) => {
    const fresh = training.startScenario(d, runId);
    expect(training.gradeScenario(d, fresh).score).toBe(0);
    const s = training.solveSample(d, runId);
    const p = training.makePayload(s);
    expect(training.replayScenario(training.scenarioBrief(d), p, runId)).toEqual(s);
    const grade = training.gradeScenario(d, s);
    expect(
      grade.checks.filter((c) => !c.passed).map((c) => c.id),
      JSON.stringify(s.events.filter((e) => !e.accepted).map((e) => [e.command.key, e.reason])),
    ).toEqual([]);
    expect(grade.solved).toBe(true);
    expect(grade.score).toBe(100);
  },
);

it("uses only inspectable station objects within each assigned chain", () => {
  for (const chain of ["tdma", "scpc"] as const) {
    const available = objects(chain).map((x) => x.id);
    for (const d of training.samples.filter((d) => d.chain === chain))
      for (const s of d.steps) if (s.kind === "inspect") expect(available, d.id).toContain(s.key);
    expect(training.choices("inspect", chain).filter((key) => !available.includes(key))).toEqual([]);
  }
});

it("will not break replay of an operator range error, while refusing arbitrary strings or added fields", () => {
  const d = training.samples[0];
  const first = training.startScenario(d, runId);
  const s = transition(first, { type: "set", source: "front", key: "txFreq", value: 3000 });
  expect(s.events[0].accepted).toBe(false);
  expect(training.replayScenario(d, training.makePayload(s), runId)).toEqual(s);
  for (const value of ["bad", true, Infinity]) {
    const invalid = transition(first, { type: "set", source: "front", key: "txFreq", value });
    expect(training.replayScenario(d, training.makePayload(invalid), runId)).toBeNull();
  }
});

it("grades TDMA burst allocation, not whether the submit instant falls on an idle slot", () => {
  const d = training.samples.find((d) => d.id === "vsat-tst-star")!;
  const s = transition(training.solveSample(d, runId), { type: "tick", source: "system", ms: 900 });
  expect(training.gradeScenario(d, s).solved).toBe(true);
});

it("refuses hidden inter-chain hardware and unselectable patch instructions", () => {
  for (const chain of ["scpc", "tdma"] as const) {
    const mounted = portBanks(chain).flatMap((bank) => bank.ports.map((p) => p.key));
    expect(training.choices("connect", chain).sort()).toEqual(mounted.sort());
    const d = training.samples.find((d) => d.chain === chain)!;
    expect(
      training.parseVsatScenarioDefinition({
        ...d,
        values: chain === "scpc" ? { tdmaSync: false } : { txFreq: 1200 },
      }),
    ).toBeNull();
    expect(
      training.parseVsatScenarioDefinition({
        ...d,
        connections: chain === "scpc" ? { celPower: false } : { mpPower: false },
      }),
    ).toBeNull();
  }
});

it("cannot earn a service check by inspecting equipment before it finishes booting", () => {
  const d = training.samples[11];
  const partial = { ...d, values: {}, steps: [d.steps[1], d.steps[4]] };
  let s = transition(training.startScenario(partial, runId), {
    type: "connect",
    source: "rear",
    key: "celPower",
    value: true,
  });
  s = transition(s, { type: "inspect", source: "diagram", key: "lan" });
  s = transition(s, { type: "tick", source: "system", ms: 3100 });
  expect(training.gradeScenario(partial, s).solved).toBe(false);
  s = transition(s, { type: "inspect", source: "diagram", key: "lan" });
  expect(training.gradeScenario(partial, s).solved).toBe(true);
});

it("holds safety breaches against transient overdrive even when final RF is healthy", () => {
  const original = training.samples[0];
  const d = { ...original, allowed: [...original.allowed, "txPower"] };
  const valid = training.solveSample(d, runId);
  let over = transition(valid, { type: "set", key: "txPower", value: -10, source: "front" });
  over = transition(over, { type: "set", key: "txPower", value: -20, source: "front" });
  expect(training.gradeScenario(d, over).checks.find((c) => c.id === "safety")?.passed).toBe(false);
});

it("rejects invented source/action bindings even if the same command effects could match", () => {
  const d = training.samples[0],
    s = training.solveSample(d, runId);
  const events = s.events.map((e, i) =>
    i === 1 ? { ...e, command: { ...e.command, source: "rear" } } : e,
  );
  expect(training.replayScenario(d, { ...training.makePayload(s), events })).toBeNull();
});

it("offers a single reversible corrective step when a required edit happened too soon", () => {
  const d = training.samples[4];
  let s = training.startScenario(d, runId);
  const apply = { type: "set", key: "lnbPower", source: "diagram", value: true } as const;
  s = transition(s, apply);
  expect(training.guidance(d, s, "en")).toBe(training.stepLabel(d.steps[0], "en"));
  s = transition(s, { type: "inspect", key: "lnb", source: "diagram" });
  expect(training.guidance(d, s, "en")).toContain("OFF");
  s = transition(s, { ...apply, value: false });
  expect(training.guidance(d, s, "en")).toBe(training.stepLabel(d.steps[1], "en"));
  s = transition(s, apply);
  expect(training.guidance(d, s, "en")).toBe(training.stepLabel(d.steps[2], "en"));
  s = transition(s, { type: "inspect", key: "cdm", source: "diagram" });
  expect(training.guidance(d, s, "en")).toBe("SOLVED");
});

it("matches TST fault conditions and strict alarm budgets for degraded exercises", () => {
  const rain = training.samples[1],
    hot = training.samples[3],
    snmp = training.samples[8];
  expect(rain.values.rain).toBe(6);
  expect(rain.targets.minMargin).toBeGreaterThanOrEqual(2);
  expect(hot.targets.maxAlarms).toBe(2);
  expect(snmp.targets.maxAlarms).toBe(1);
  const notCleared = { ...snmp, targets: { ...snmp.targets, maxAlarms: 0 } };
  const solved = training.solveSample(snmp, runId);
  const ack = transition(solved, { type: "ack", key: "snmp", source: "front" });
  expect(training.gradeScenario(notCleared, ack).checks.find((x) => x.id === "alarms")?.passed).toBe(
    false,
  );
});

it("requires checking the corrected margin after AUPC acquires feedback, not just enabling it", () => {
  const d = training.samples[1];
  let s = training.startScenario(d, runId);
  const verify = { type: "inspect", source: "diagram", key: "cdm" } as const;
  s = transition(s, { type: "inspect", source: "diagram", key: "weather" });
  s = transition(s, { type: "set", source: "front", key: "aupc", value: true });
  expect(training.guidance(d, s, "en")).toContain("Wait");
  s = transition(s, verify);
  s = transition(s, { type: "tick", source: "system", ms: 4000 });
  expect(training.gradeScenario(d, s).solved).toBe(false);
  s = transition(s, verify);
  expect(training.gradeScenario(d, s).solved).toBe(true);
});

it("invalidates completed observations when an ordered prerequisite changes and rejects a no-op as proof", () => {
  const d = training.samples[4];
  const done = training.solveSample(d, runId);
  const off = transition(done, { type: "set", source: "front", key: "lnbPower", value: false });
  const recovered = transition(off, { type: "set", source: "front", key: "lnbPower", value: true });
  expect(training.gradeScenario(d, recovered).solved).toBe(false);
  expect(training.guidance(d, recovered, "en")).toBe(training.stepLabel(d.steps[2], "en"));
  const first = training.startScenario(d, runId);
  let s = transition(first, { type: "set", source: "front", key: "lnbPower", value: true });
  for (const e of done.events) s = transition(s, e.command);
  expect(training.gradeScenario(d, s).solved).toBe(false);
});

it("lists the required access and maintenance screen for the transfer and persistence steps", () => {
  const d = training.samples[9];
  const next = training.guidance(
    d,
    transition(training.startScenario(d, runId), { type: "inspect", source: "diagram", key: "cdm" }),
    "en",
  );
  expect(next).toContain("Maintenance");
  expect(next).toContain("Control");
});

it("retains CDM Fault/Clear/Fault separately from RADview and learner commands across replay", () => {
  const d = training.samples[4];
  const initial = training.startScenario(d, "run");
  let state = initial;
  for (const value of [true, false]) {
    state = transition(state, { type: "tick", source: "system", ms: 200 });
    state = transition(state, { type: "set", key: "lnbPower", source: "front", value });
  }
  expect(state.events).toHaveLength(2);
  expect(state.cdmLog?.map(({ at, kind, title }) => [at, kind, title])).toEqual([
    [0, "Fault", "Demod Lock"], [200, "Clear", "Demod Lock"], [400, "Fault", "Demod Lock"],
  ]);
  expect(initial.cdmLog).toHaveLength(1);
  expect(training.replayScenario(training.scenarioBrief(d), training.makePayload(state))).toEqual(state);
  expect(training.gradeScenario(d, state).solved).toBe(false);
  expect(training.startScenario(training.samples[6], "another").cdmLog).toEqual([]);
  for (let i = 0; i < 260; i++) {
    state = transition(state, { type: "set", key: "lnbPower", source: "front", value: i % 2 === 0 });
  }
  expect(state.cdmLog).toHaveLength(255);
  expect(state.cdmLog.at(-1)?.kind).toBe("Fault");
});

it("keeps diagnosis tasks bilingual without naming repair targets, retaining setup and safety instructions", () => {
  for (const index of [4, 5, 6, 7]) {
    const d = training.scenarioBrief(training.samples[index]);
    expect([d.name, d.title, d.titleEn, d.description, d.descriptionEn].join(" "))
      .not.toMatch(/LNB|MP4100|cấp nguồn|power supply|cross-connect|nối chéo|Star|VLAN|2048|MIR/i);
  }
  expect(training.samples[3].descriptionEn).toContain("Leave protection engaged");
  expect(training.samples[9].descriptionEn).toContain("before transferring");
});

it("recomputes legacy front ACK exactly without using it as a repair or CDM event", () => {
  const d = training.samples[4];
  const start = training.startScenario(d, runId);
  const command = { type: "ack", key: "unlock", source: "front" } as const;
  const legacy = { seq: 1, at: 0, runId, scenarioId: d.id, command, accepted: true, reason: "ok", before: false, after: true };
  const payload = { ...training.makePayload(start), events: [legacy] };
  const resumed = training.replayScenario(d, payload)!;
  expect(resumed.cdmLog).toEqual(start.cdmLog);
  expect(training.gradeScenario(d, resumed).solved).toBe(false);
  expect(training.replayScenario(d, { ...payload, events: [{ ...legacy, before: true }] })).toBeNull();
  const nms = transition(start, { type: "access", source: "nms", key: "nms", value: "control" });
  const acked = transition(nms, { ...command, source: "nms" });
  expect(acked.acknowledged.unlock).toBe(true);
  expect(acked.cdmLog).toEqual(start.cdmLog);
  const fixed = transition(acked, { type: "set", key: "lnbPower", source: "front", value: true });
  const removed = transition(fixed, { type: "clear", source: "nms", key: "unlock" });
  expect(removed.history.some(a => a.id === "unlock")).toBe(false);
  expect(removed.cdmLog.map(e => e.kind)).toEqual(["Fault", "Clear"]);
  const again = transition(removed, { type: "set", key: "lnbPower", source: "front", value: false });
  expect(again.acknowledged.unlock).toBeUndefined();
  expect(training.replayScenario(d, training.makePayload(again))).toEqual(again);
});
