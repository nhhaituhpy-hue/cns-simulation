import { describe, expect, it } from "vitest";
import {
  type VhfScenarioDefinition,
  deviceName,
  parseVhfBrief,
  step,
  parseVhfScenarioDefinition,
  samples,
  scenarioBrief,
} from "@/modules/operations/vhf/scenario";

describe("TST Scenario Parameters", () => {
  it("has ten bilingual exercises, each projecting a valid exam brief without answers", () => {
    expect(samples).toHaveLength(10);
    expect(new Set(samples.map((d) => d.id)).size).toBe(10);
    for (const d of samples) {
      expect(parseVhfScenarioDefinition(JSON.parse(JSON.stringify(d))), d.id).toEqual(d);
      expect(d.titleEn).not.toEqual(d.title);
      expect(d.descriptionEn).not.toEqual(d.description);
      const brief = scenarioBrief(d);
      expect(brief).not.toHaveProperty("steps");
      expect(parseVhfBrief(brief)).toEqual(brief);
      expect(parseVhfBrief(d)).toBeNull();
      expect(parseVhfScenarioDefinition(brief)).toBeNull();
    }
  });
  it("rejects unknown, unsafe or unreachable fields rather than defaulting silently", () => {
    for (const invalid of [
      { moduleId: "dme-320" },
      { schemaVersion: 2 },
      { steps: [] },
      { titleEn: "" },
      { pin: "test" },
      { allowed: [] },
      { allowed: ["rssiThreshold", "__proto__"] },
      { values: { txFrequency: 118020 } },
      { faults: { unlisted: true } },
      { connections: { ac: 1 } },
      { steps: [{ kind: "set", key: "swr", value: 1 }] },
      { steps: [{ kind: "set", key: "rssiThreshold", value: 43 }] },
    ]) {
      expect(parseVhfScenarioDefinition({ ...samples[2], ...invalid })).toBeNull();
    }
  });
});

import { gradeScenario, startScenario, replayScenario, makePayload } from "@/modules/operations/vhf/scenario";
import { snapshot, transition, type Command } from "@/modules/operations/vhf/engine";

const tick = (ms: number): Command => ({ type: "tick", source: "system", ms });
const set = (key: string, value: Command["value"]): Command => ({ type: "set", source: "front", key, value });
const wire = (key: string, value = true): Command => ({ type: "connect", source: "rear", key, value });
const bite = (key: string): Command => ({ type: "inspect", source: "front", unit: "tx", key });
const ack = (key: string): Command => ({ type: "ack", source: "rcms", key });
const press: Command = { type: "press", source: "front" };
const release: Command = { type: "release", source: "front" };
const paths: Command[][] = [
  [
    { type: "power", unit: "tx", source: "front", ms: 2000 },
    tick(1100),
    { type: "recall", unit: "tx", source: "front", value: 2 },
    set("squelch", true),
    press,
    release,
  ],
  [
    set("txFrequency", 118005),
    { type: "store", unit: "tx", value: 100, source: "front" },
    { type: "recall", unit: "tx", value: 100, source: "front" },
  ],
  [set("rssiThreshold", 10)],
  [bite("highSwr"), set("txLow", true), ack("highSwr")],
  [tick(1000), bite("pa"), ack("pa")],
  [wire("dc", false), wire("ac"), wire("dc"), tick(2000)],
  [press, release, wire("lan1"), wire("lan2"), tick(2000)],
  [
    set("txService", false),
    set("rxService", false),
    tick(1500),
    { type: "press", source: "rrc" },
    { type: "release", source: "rrc" },
  ],
  [press, tick(5100), release, press, release],
  [set("audioSource", "Mic"), set("keySource", "Mic"), press, release],
];
function play(index: number, commands: Command[] = paths[index]) {
  return commands.reduce(transition, startScenario(samples[index], "run-test"));
}
describe("VHF evidence", () => {
  samples.forEach((d, i) =>
    it(`replays and solves ${d.id} from real commands`, () => {
      expect(gradeScenario(d, play(i, [])).score).toBe(0);
      const state = play(i);
      const payload = JSON.parse(JSON.stringify(makePayload(state)));
      const restored = replayScenario(scenarioBrief(d), payload, "run-test");
      expect(restored, JSON.stringify(payload.events)).not.toBeNull();
      if (!restored) return;
      const grade = gradeScenario(d, restored);
      expect(
        grade.score,
        JSON.stringify([
          grade.checks.filter((c) => !c.passed),
          state.events.map((e) => [e.command.type, e.reason]),
        ]),
      ).toBe(100);
      expect(grade.solved).toBe(true);
    }),
  );
  it("does not infer proof from final state, rejected, partial or out-of-order actions", () => {
    expect(gradeScenario(samples[2], { ...play(2), events: [] }).solved).toBe(false);
    expect(gradeScenario(samples[2], play(2, [set("rssiThreshold", 45)])).score).toBe(0);
    expect(gradeScenario(samples[2], play(2, [...paths[2], set("rssiThreshold", 35)])).solved).toBe(false);
    expect(gradeScenario(samples[8], play(8, [press, release, press, release])).solved).toBe(false);
    expect(
      gradeScenario(samples[9], play(9, [...paths[9].slice(0, 2).reverse(), press, release])).solved,
    ).toBe(false);
    expect(gradeScenario(samples[1], play(1, [...paths[1], set("txFrequency", 118025)])).solved).toBe(false);
  });
  it("rejects altered run, definition, event, secret, trainer and final-state injection", () => {
    const d = samples[2];
    const body = makePayload(play(2));
    const event = body.events[0];
    expect(replayScenario(d, body, "another")).toBeNull();
    expect(replayScenario(samples[0], body)).toBeNull();
    for (const patch of [
      { now: -1 },
      { now: 1.5 },
      { state: {} },
      { runId: "other" },
      { events: "x" },
      ...[
        { seq: 42 },
        { after: 2 },
        { accepted: false },
        { scenarioId: "fake" },
        { runId: "other" },
        { command: { ...event.command, pin: "private" } },
        { command: { ...event.command, source: "trainer" } },
      ].map((override) => ({ events: [{ ...event, ...override }] })),
    ])
      expect(replayScenario(d, { ...body, ...patch })).toBeNull();
  });
});

it("never passes unsafe or stale dependent evidence", () => {
  // Acknowledge first, then read BITE cannot count as BITE → acknowledge.
  expect(gradeScenario(samples[4], play(4, [tick(500), ack("pa"), bite("pa")])).solved).toBe(false);
  expect(gradeScenario(samples[3], play(3, [...paths[3], press])).solved).toBe(false);
  // A local test with LAN already up is not the offline exercise.
  expect(
    gradeScenario(
      samples[6],
      play(6, [
        wire("lan1"),
        tick(2000),
        press,
        release,
        wire("lan1", false),
        wire("lan1"),
        wire("lan2"),
        tick(2000),
      ]),
    ).solved,
  ).toBe(false);
  // The wrong channel cannot be stored, corrected and counted without recalling again.
  expect(
    gradeScenario(
      samples[1],
      play(1, [
        ...paths[1],
        set("txFrequency", 118025),
        { type: "store", source: "front", unit: "tx", value: 100 },
        set("txFrequency", 118005),
        { type: "store", source: "front", unit: "tx", value: 100 },
      ]),
    ).solved,
  ).toBe(false);
});
it("accepts a JSON clone from the server boundary and fails closed on invalid step ranges", () => {
  expect(parseVhfScenarioDefinition(structuredClone(samples[2]))).toEqual(samples[2]);
  expect(
    parseVhfScenarioDefinition({
      ...samples[2],
      steps: [{ kind: "set", key: "rssiThreshold", value: 8, max: 6 }],
    }),
  ).toBeNull();
});

it("requires a real PSU outage, not a cable sequence while AC was already live", () => {
  const live = play(5, [
    wire("ac"),
    wire("dc", false),
    wire("ac", false),
    wire("ac"),
    wire("dc"),
    tick(1000),
  ]);
  expect(gradeScenario(samples[5], live).solved).toBe(false);
});
it("requires a short second transmission after releasing a timed out key", () => {
  expect(
    gradeScenario(samples[8], play(8, [press, tick(5100), release, press, tick(5100), release])).solved,
  ).toBe(false);
});
it("rejects actions locked by initial access levels and ungrantable field choices", () => {
  const d = samples[2];
  const restricted = { ...d, values: { ...d.values, rxLevel: "Restricted" } };
  expect(parseVhfScenarioDefinition(restricted)).toBeNull();
  expect(parseVhfScenarioDefinition({ ...restricted, allowed: [...d.allowed, "access"] })).not.toBeNull();
  expect(
    parseVhfScenarioDefinition({
      ...d,
      allowed: ["rxModulation"],
      steps: [{ kind: "set", key: "rxModulation", value: "AM" }],
    }),
  ).toBeNull();
});
it("requires configuration to hold when proving the dependent PTT operation", () => {
  const stale = play(9, [
    ...paths[9].slice(0, 2),
    set("audioSource", "Auto"),
    press,
    release,
    set("audioSource", "Mic"),
  ]);
  expect(gradeScenario(samples[9], stale).solved).toBe(false);
});
it("can override the simulated keypad profile without including a PIN in JSON or proof", () => {
  const d = parseVhfScenarioDefinition({
    ...samples[2],
    allowed: ["access", "rssiThreshold"],
    accessProfile: "TST-B",
    values: { ...samples[2].values, rxLevel: "Operator" },
  });
  if (!d) throw new Error("missing TST profile");
  const start = startScenario(scenarioBrief(d), "profile-run");
  const wrong = transition(start, {
    type: "access",
    source: "front",
    unit: "rx",
    value: "SysOp",
    pin: "1881",
  });
  expect(wrong.events[0].accepted).toBe(false);
  const right = transition(wrong, {
    type: "access",
    source: "front",
    unit: "rx",
    value: "SysOp",
    pin: "7002",
  });
  expect(right.events.at(-1)?.accepted).toBe(true);
  const end = transition(right, set("rssiThreshold", 10));
  expect(JSON.stringify([makePayload(end), d])).not.toMatch(/1881|7002|"pin":/);
  expect(gradeScenario(d, end).solved).toBe(true);
  expect(replayScenario(d, makePayload(end))?.customPin).toBe(true);
  expect(parseVhfScenarioDefinition({ ...d, accessProfile: "7002" })).toBeNull();
});

it("discards local SQ and PTT proof after leaving CH 02 until the ordered steps are repeated", () => {
  const recall = paths[0][2];
  const wrong = [...paths[0].slice(0, 4), { ...recall, value: 3 }, press, release, recall];
  const grade = gradeScenario(samples[0], play(0, wrong));
  expect(grade.solved).toBe(false);
  expect(grade.checks.map((c) => c.passed)).toEqual([true, true, false, false, false]);
  const retry = [...wrong, set("squelch", false), set("squelch", true), press, release];
  expect(gradeScenario(samples[0], play(0, retry)).solved).toBe(true);
});

it("requires uninterrupted AC before reconnecting DC, and accepts a fresh recovery", () => {
  const wrong = [wire("dc", false), wire("ac"), wire("ac", false), wire("dc"), wire("ac"), tick(2000)];
  const grade = gradeScenario(samples[5], play(5, wrong));
  expect(grade.solved).toBe(false);
  expect(grade.checks.map((c) => c.passed)).toEqual([true, true, false, false]);
  const retry = [...wrong, wire("ac", false), ...paths[5]];
  expect(gradeScenario(samples[5], play(5, retry)).solved).toBe(true);
});

it.each([0, 6, 7])("confirms delayed PTT only for the held input at the RF edge (sample %i)", (index) => {
  const sample = samples[index];
  const d = { ...sample, values: { ...sample.values, rfDelay: 100 } };
  const path = paths[index];
  const pos = path.findIndex((c) => c.type === "press");
  const start = path.slice(0, pos);
  const down = path[pos];
  const up = path[pos + 1];
  const end = path.slice(pos + 2);
  const run = (...commands: Command[]) =>
    [...start, ...commands].reduce(transition, startScenario(d, "run-delay"));
  const early = run(down, tick(99), up, tick(300), ...end);
  expect(gradeScenario(d, early).solved).toBe(false);
  const delayed = run(down, tick(300), up, ...end);
  expect(delayed.events.some((e) => e.reason === "rf-delay")).toBe(true);
  expect(gradeScenario(d, delayed).score).toBe(100);
  expect(gradeScenario(d, run(down, tick(99), up, down, tick(100), up, ...end)).solved).toBe(true);
});

it("cannot use a later RF edge to repair an out-of-order press", () => {
  const d = { ...samples[0], values: { ...samples[0].values, rfDelay: 100 } };
  const commands = [...paths[0].slice(0, 3), press, set("squelch", true), tick(300), release];
  const state = commands.reduce(transition, startScenario(d, "run-early"));
  expect(state.events.some((e) => e.reason === "rf-delay")).toBe(true);
  expect(gradeScenario(d, state).checks.map((c) => c.passed)).toEqual([true, true, true, false, false]);
});

it("does not borrow RF from another input or confirm a silent local key", () => {
  const d = { ...samples[0], values: { ...samples[0].values, rfDelay: 100 } };
  const start = paths[0].slice(0, 4);
  const remote: Command = { type: "press", source: "rrc" };
  const remoteUp: Command = { ...remote, type: "release" };
  const wrong = [...start, tick(2000), remote, tick(300), press, tick(50), remoteUp, release];
  const state = wrong.reduce(transition, startScenario(d, "run-wrong"));
  expect(state.events.filter((e) => e.command.type === "press" && e.accepted)).toHaveLength(2);
  expect(gradeScenario(d, state).solved).toBe(false);
  const muted = { ...d, connections: { headset: false } };
  const silent = [...start, press, tick(300), release].reduce(transition, startScenario(muted, "run-silent"));
  expect(gradeScenario(muted, silent).solved).toBe(false);
});

it.each(["tx", "rx"] as const)("accepts inspect/ack for a real %s SIP diagnostic", (unit) => {
  const key = `${unit}SipAlarm`;
  const d = {
    ...samples[3],
    values: { [key]: true },
    faults: { sip: true },
    steps: [step("inspect", key), step("ack", key)],
  };
  const start = startScenario(d, "run-sip");
  expect(snapshot(start).alarms).toContainEqual(expect.objectContaining({ id: key, unit }));
  const end = transition(transition(start, { ...bite(key), unit }), ack(key));
  expect(gradeScenario(d, end).solved).toBe(true);
  expect(parseVhfScenarioDefinition(d)).toEqual(d);
});

it.each(["tx", "rx"] as const)("allows remote ACK but not front inspection of %s power loss", (unit) => {
  const key = `${unit}PowerLoss`;
  const d: VhfScenarioDefinition = {
    ...samples[3],
    connections: unit === "tx" ? { txDc: false } : { rxAc: false, rxDc: false },
    steps: [step("ack", key)],
  };
  const start = startScenario(d, "run-power-loss");
  expect(snapshot(start).alarms).toContainEqual(expect.objectContaining({ id: key, unit }));
  expect(transition(start, { ...bite(key), unit }).events.at(-1)?.accepted).toBe(false);
  expect(parseVhfScenarioDefinition(d)).toEqual(d);
  expect(gradeScenario(d, transition(start, ack(key))).solved).toBe(true);
  expect(parseVhfScenarioDefinition({ ...d, steps: [step("inspect", key)] })).toBeNull();
});

it("does not treat non-alarm inputs as diagnostic criteria", () => {
  for (const key of ["lowInput", "standbyTx", "standbyRx", "keepalive"]) {
    for (const kind of ["inspect", "ack"] as const) {
      const d = { ...samples[3], faults: { [key]: true }, steps: [step(kind, key)] };
      expect(snapshot(transition(startScenario(d, "run-fault"), tick(3000))).alarms.map((a) => a.id))
        .not.toContain(key);
      expect(parseVhfScenarioDefinition(d), `${kind}:${key}`).toBeNull();
    }
  }
});

it("distinguishes both PSU REM connections in Vietnamese and English", () => {
  expect(deviceName("rem", "vi")).toBe("TX REM ↔ PSU REM1");
  expect(deviceName("rem", "en")).toBe("TX REM ↔ PSU REM1");
  expect(deviceName("rem2", "vi")).toBe("PSU REM2 · Thoại xa");
  expect(deviceName("rem2", "en")).toBe("PSU REM2 · Remote line");
});

it("hands over an already transferred pair without counting the protection delay as student time", () => {
  const d = { ...samples[4], id: "copied" };
  const brief = scenarioBrief(d);
  const start = startScenario(brief, "run");
  expect(snapshot(start)).toMatchObject({ txStandby: true, backup: true });
  expect(start.now).toBe(0);
  expect(start.events).toEqual([]);
  expect(start.history).toContainEqual(expect.objectContaining({ at: -500, status: "active" }));
  expect(gradeScenario(d, start).score).toBe(0);
  const done = transition(transition(start, bite("pa")), ack("pa"));
  expect(gradeScenario(d, done).solved).toBe(true);
  const later = transition(done, tick(500));
  expect(later.events).toHaveLength(2);
  expect(replayScenario(brief, makePayload(later))).toEqual(later);
  expect(startScenario(brief, "retry").events).toEqual([]);
  const legacy = { ...brief };
  Reflect.deleteProperty(legacy, "handover");
  const previous = transition(startScenario(legacy, "run"), tick(500));
  expect(previous.events.at(-1)).toMatchObject({ at: 500, reason: "backup" });
  expect(replayScenario(legacy, makePayload(previous))).toEqual(previous);
  expect(replayScenario(brief, makePayload(previous))).toBeNull();
  expect(snapshot(startScenario({ ...brief, connections: { select: false } }, "run")).backup).toBe(false);
  expect(parseVhfBrief({ ...brief, handover: true })).toBeNull();
});

it("keeps the SWR condition but reports no live VSWR without RF and requires RCMS ACK", () => {
  const d = samples[3];
  const s = startScenario(d, "run");
  expect(snapshot(s)).toMatchObject({ watts: 0, measuredSwr: null, low: true });
  for (const source of ["front", "mdt"] as const) {
    const rejected = transition(s, { ...ack("highSwr"), unit: "tx", source });
    expect(rejected.events.at(-1)?.accepted).toBe(false);
    expect(rejected.ack).toEqual([]);
  }
  const after = transition(s, ack("highSwr"));
  expect(snapshot(after).alarms).toContainEqual(expect.objectContaining({ id: "highSwr", ack: true }));
  expect(gradeScenario(d, after).solved).toBe(false);
  const keyed = transition(startScenario(samples[1], "healthy"), press);
  expect(snapshot(keyed).measuredSwr).toBe(snapshot(keyed).swr);
  expect(snapshot(transition(keyed, release)).measuredSwr).toBeNull();
});

it("keeps solution settings out of diagnosis prompts but preserves the TST rubric and safety drills", () => {
  for (const index of [2, 9]) {
    const d = scenarioBrief(samples[index]);
    expect([d.name, d.title, d.titleEn, d.description, d.descriptionEn].join(" "))
      .not.toMatch(/RSSI|threshold|ngưỡng|8–12|nguồn kích|key source|audio source/i);
  }
  expect(samples[2].steps[0]).toMatchObject({ key: "rssiThreshold", value: 8, max: 12 });
  expect(samples[3].descriptionEn).toContain("Do not transmit");
  expect(samples[1].descriptionEn).toContain("118.005");
});

it("accepts only the exact legacy front ACK event and preserves BITE and no-transmit requirements", () => {
  const d = samples[3];
  const before = play(3, [bite("highSwr"), set("txLow", true)]);
  const command = { type: "ack", source: "front", unit: "tx", key: "highSwr" } as const;
  const legacy = { seq: 3, at: 0, command, accepted: true, before: false, after: true,
    reason: "ok", runId: before.runId, scenarioId: d.id };
  const payload = { ...makePayload(before), events: [...before.events, legacy] };
  expect(gradeScenario(d, replayScenario(d, payload)!).solved).toBe(true);
  expect(replayScenario(d, { ...payload, events: [...before.events, { ...legacy, after: false }] })).toBeNull();
});

it("does not apply legacy front ACK to an opted-in handover", () => {
  const d = samples[4];
  const state = transition(startScenario(d, "run"), bite("pa"));
  const payload = makePayload(state);
  const fake = { seq: 2, at: 0, runId: state.runId, scenarioId: d.id, accepted: true, reason: "ok",
    command: { type: "ack", source: "front", key: "pa", unit: "tx" }, before: false, after: true };
  expect(replayScenario(d, { ...payload, events: [...payload.events, fake] })).toBeNull();
});
