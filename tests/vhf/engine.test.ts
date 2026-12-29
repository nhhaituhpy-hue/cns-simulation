import { expect, test } from "vitest";
import * as radio from "../../src/modules/operations/vhf/engine";

test("Table 78 covers every slot without treating the designator as the carrier", () => {
  expect([118000, 118005, 118010, 118015, 118025, 136990].map((k) => radio.frequency(k))).toEqual([
    { hz: 118000000, bandwidth: 25 },
    { hz: 118000000, bandwidth: 8.33 },
    { hz: 118008333, bandwidth: 8.33 },
    { hz: 118016667, bandwidth: 8.33 },
    { hz: 118025000, bandwidth: 25 },
    { hz: 136991667, bandwidth: 8.33 },
  ]);
  for (const k of [118020, 118045, 118070, 118095, 118005.1, 117995, 136995, NaN, Infinity])
    expect(radio.frequency(k)).toBeNull();
});

test("typed catalog rejects off-grid values, unsupported options and malformed IPv4", () => {
  const { params, validValue } = radio;
  expect(new Set(params.map((p) => p.key)).size).toBe(params.length);
  for (const p of params) expect(validValue(p, p.default), p.key).toBe(true);
  for (const [key, good, bad] of [
    ["ip1", "192.0.2.1", "256.10.1.2"],
    ["txPower", 46.9, 47.1],
    ["lowPower", 41, 40.9],
    ["txTimeout", 0, 6],
    ["rssiThreshold", -5, 43],
    ["snThreshold", 20, 4],
    ["keySource", "Line", "Inband"],
    ["rxFrequency", 136990, 118020],
    ["txModulation", "AM", "FM"],
    ["modgenHz", 5000, 5001],
    ["txService", true, "true"],
  ] as const) {
    const param = params.find((p) => p.key === key)!;
    expect(validValue(param, good), key).toBe(true);
    expect(validValue(param, bad), key).toBe(false);
  }
});

import {
  initial,
  snapshot,
  transition,
  type Command,
  type State,
  type Value,
} from "../../src/modules/operations/vhf/engine";
const tick = (s: State, ms: number) => transition(s, { type: "tick", source: "system", ms });
const set = (s: State, key: string, value: Value, source: Command["source"] = "front") =>
  transition(s, { type: "set", key, value, source });
const plug = (s: State, key: string, value = false) =>
  transition(s, { type: "connect", source: "rear", key, value });
const fault = (s: State, key: string, value = true) =>
  transition(s, { type: "fault", source: "trainer", key, value });
const press = (s: State, source: Command["source"] = "front") => transition(s, { type: "press", source });
const release = (s: State, source: Command["source"] = "front") => transition(s, { type: "release", source });
const last = (s: State) => s.events.at(-1)!;

test("TST fixture: independent supplies, 100 channels and protected initial values", () => {
  const s = initial({ values: { bad: true, txPower: 100 }, connections: { bogus: true } });
  expect(s.channels.tx).toHaveLength(100);
  expect(s.channels.rx[99]).toBe(120475);
  expect(s.values.bad).toBeUndefined();
  expect(s.values.txPower).toBe(47);
  expect(s.connections.bogus).toBeUndefined();
  expect(snapshot(s)).toMatchObject({
    tx: true,
    rx: true,
    txSource: "AC",
    rxSource: "AC",
    volts: 28,
    psu: true,
    sip: "connected",
    keyed: false,
    sq: true,
    audio: true,
    alarms: [],
  });
  expect(snapshot(initial({ connections: { ac: false }, values: { dcVoltage: 21 } }))).toMatchObject({
    txSource: "DC",
    rxSource: "AC",
    volts: 21,
    low: true,
  });
  expect(
    snapshot(initial({ connections: { ac: false }, values: { psuModel: "PSU-7007", dcVoltage: 21 } })),
  ).toMatchObject({ volts: 28, low: false });
  expect(snapshot(initial({ connections: { ac: false, dc: false } }))).toMatchObject({
    tx: false,
    rx: true,
    psu: false,
  });
});

test("PDF 193: PSU BITE uses TX REM to PSU REM1, not the TX–RX link", () => {
  const s = initial();
  const noLink = plug(s, "link");
  expect(snapshot(noLink)).toMatchObject({ psuBite: true, linked: false });
  const noRem = plug(s, "rem");
  expect(snapshot(noRem)).toMatchObject({ psuBite: false, linked: true, tx: true });
  expect(snapshot(noRem).alarms).toContainEqual(expect.objectContaining({ id: "psuBus" }));
  expect(snapshot(plug(noRem, "rem", true)).psuBite).toBe(true);
  expect(snapshot(initial({ values: { addressOut1: 102 } })).psuBite).toBe(false);
  expect(snapshot(initial({ values: { txBaud: 4800 } })).psuBite).toBe(false);
});

test("REM2 carries the two-wire remote line, not the PSU BITE bus", () => {
  const s = initial();
  expect(snapshot(s)).toMatchObject({ line: true, psuBite: true });
  const unplugged = plug(s, "rem2");
  expect(snapshot(unplugged)).toMatchObject({ line: false, psuBite: true, linked: true });
  expect(last(press(unplugged, "rear")).accepted).toBe(false);
  const held = press(plug(unplugged, "rem2", true), "rear");
  expect(snapshot(held)).toMatchObject({ audioInput: "Line", txAudio: true });
  expect(snapshot(plug(held, "rem2"))).toMatchObject({ keyed: false, txAudio: false, psuBite: true });
});

test("Line audio needs both REM legs even before the rear key is released", () => {
  const held = press(initial(), "rear");
  expect(snapshot(held).txAudio).toBe(true);
  for (const key of ["rem", "rem2"]) {
    const connections = { ...held.connections, [key]: false };
    expect(snapshot({ ...held, connections }).txAudio, key).toBe(false);
  }
});

test("BITE limits distinguish alert from alarm; failed main requires relay wiring", () => {
  for (const [key, v] of [
    ["rx12V", 9],
    ["rx5V", 5.7],
    ["rx3V3", 2.7],
    ["rxTemperature", 86],
    ["rxCurrent", 0.46],
    ["ifCurrent", 91],
    ["lnaCurrent", 19],
    ["rxLoLevel", 14],
  ] as const) {
    const s = initial({ values: { rxMain: true, [key]: v } });
    expect(snapshot(s), key).toMatchObject({ rxStandby: true, relay: true });
    expect(snapshot(s).alarms).toContainEqual(expect.objectContaining({ id: key, severity: "alarm" }));
  }
  const alert = snapshot(initial({ values: { rxMain: true, rxCurrent: 0.45 } }));
  expect(alert.rxStandby).toBe(false);
  expect(alert.alarms[0].severity).toBe("alert");
  const s = initial({
    values: { txMain: true, backupEnabled: true },
    faults: { pa: true },
    connections: { alarm: false },
  });
  expect(snapshot(s)).toMatchObject({ txStandby: true, backup: false, relay: false });
  expect(s.history[0].status).toBe("active");
});

const power = (s: State, ms = 2000) => transition(s, { type: "power", source: "front", unit: "tx", ms });
const access = (s: State, pin: string, value = "SysOp") =>
  transition(s, { type: "access", source: "front", unit: "tx", pin, value });
const recall = (s: State, value: number) =>
  transition(s, { type: "recall", source: "front", unit: "tx", value });
test("PIN never enters state or proof; levels, source and scenario permissions compose", () => {
  const s = initial({ values: { txLevel: "Restricted" }, pin: "7392" });
  expect(last(access(s, "1881")).accepted).toBe(false);
  expect(last(set(s, "txVolume", 75)).accepted).toBe(true);
  expect(last(recall(s, 2)).accepted).toBe(true);
  for (const src of ["mdt", "front", "rrc", "rcms"] as const)
    expect(last(set(s, "txFrequency", 118005, src)).accepted).toBe(false);
  const unlocked = access(s, "7392");
  expect(unlocked.values.txLevel).toBe("SysOp");
  expect(JSON.stringify(unlocked)).not.toContain("7392");
  expect(last(set(unlocked, "txPower", 46.5, "mdt")).accepted).toBe(true);
  expect(last(set(s, "txLevel", "SysOp")).accepted).toBe(false);
  expect(last(set(initial(), "txPower", 46.55)).accepted).toBe(false);
  expect(last(set(initial(), "swr", 4)).accepted).toBe(false);
  const locked = initial({ allowed: [] });
  for (const denied of [
    power(locked),
    plug(locked, "ac"),
    set(locked, "txPower", 45),
    access(locked, "1881"),
    recall(locked, 1),
  ])
    expect(last(denied).accepted).toBe(false);
  expect(last(press(locked)).accepted).toBe(true);
  expect(last(set(initial({ values: { txSingle: true } }), "txFrequency", 118005)).accepted).toBe(false);
});

test("store, recall and clear operate on the intended bank without mutating previous states", () => {
  const base = initial();
  const s = set(base, "txFrequency", 118005);
  const cmd: Command = { source: "front", type: "store", unit: "tx", value: 100 };
  const saved = transition(s, cmd);
  expect(saved.channels.tx[99]).toBe(118005);
  expect(s.channels.tx[99]).toBe(120475);
  expect(saved.channels.rx[99]).toBe(120475);
  expect(base.values.txFrequency).toBe(118000);
  expect(recall(recall(saved, 1), 100).values.txFrequency).toBe(118005);
  expect(last(recall(transition(saved, { ...cmd, key: "clear" }), 100)).accepted).toBe(false);
  for (const n of [0, 101, 1.5]) expect(last(recall(s, n)).accepted).toBe(false);
});

test("front panel main saves only that unit; power loss discards pending edits", () => {
  const s = set(set(initial(), "txPower", 43), "rxVolume", 70);
  expect(s.stored.txPower).toBe(47);
  expect(power(s).values.txPower).toBe(47);
  expect(last(power(s, 1999)).accepted).toBe(false);
  const saved = transition(s, { type: "main", source: "front", unit: "tx" });
  expect(saved.stored.txPower).toBe(43);
  expect(saved.stored.rxVolume).toBe(50);
  expect(snapshot(power(power(s))).txBoot).toBe(true);
  expect(set(s, "txPower", 42, "mdt").stored.txPower).toBe(42);
});

test("acknowledgement preserves the fault until cleared and never carries to next occurrence", () => {
  const s = fault(initial(), "pa");
  const cmd: Command = { type: "ack", source: "rcms", key: "pa" };
  const ack = transition(s, cmd);
  expect(snapshot(ack).alarms[0]).toMatchObject({ id: "pa", ack: true });
  const next = fault(fault(ack, "pa", false), "pa");
  expect(snapshot(next).alarms[0].ack).toBe(false);
  expect(next.history.filter((h) => h.alarm.id === "pa").map((h) => h.status)).toEqual([
    "active",
    "ack",
    "cleared",
    "active",
  ]);
  expect(last(transition(s, { ...cmd, type: "fault", value: false })).accepted).toBe(false);
  expect(last(transition(s, { ...cmd, type: "inspect", source: "front" })).accepted).toBe(true);
});

test("physical routing, audio source, mute, squelch and SWR protection", () => {
  const s = initial();
  expect(snapshot(press(s))).toMatchObject({
    keyed: true,
    watts: 50,
    txAudio: true,
    sidetone: true,
    audio: false,
  });
  expect(snapshot(press(plug(s, "mic")))).toMatchObject({ keyed: true, txAudio: false, sidetone: false });
  expect(snapshot(press(plug(s, "link"))).audio).toBe(true);
  expect(snapshot(press(set(s, "audioSource", "Line"))).sidetone).toBe(false);
  expect(snapshot(press(set(s, "keySource", "Line"))).keyed).toBe(false);
  expect(snapshot(press(s, "rear")).audioInput).toBe("Line");
  expect(snapshot(press(s, "rrc")).sidetone).toBe(true);
  expect(snapshot(press(plug(s, "txAnt")))).toMatchObject({ low: true, watts: 12.59 });
  const quiet = plug(s, "rxAnt");
  expect(snapshot(quiet).audio).toBe(false);
  expect(snapshot(set(quiet, "squelch", false))).toMatchObject({ audio: true, signal: false });
  const gate = set(s, "sqMode", "RSSI");
  const at = (s: State, n: number) => set(s, "rssi", n, "trainer");
  expect(snapshot(at(gate, 17)).sq).toBe(true);
  expect(snapshot(at(gate, 16)).sq).toBe(false);
  expect(snapshot(at(at(gate, 16), 18)).sq).toBe(false);
  expect(snapshot(set(at(gate, 16), "sqMode", "OR")).sq).toBe(true);
  expect(snapshot(set(at(gate, 16), "sqMode", "AND")).sq).toBe(false);
});

test("network layers: dual LAN, IP, secure policies, service and local fallback", () => {
  const s = initial();
  const one = plug(s, "lan1");
  const none = plug(one, "lan2");
  expect(snapshot(one)).toMatchObject({ lan1: false, lan2: true, rcms: true, sip: "connected" });
  expect(snapshot(none)).toMatchObject({ rcms: false, mdt: false, sip: "disconnected" });
  expect(last(press(none, "rrc")).accepted).toBe(false);
  expect(last(press(none)).accepted).toBe(true);
  expect(snapshot(set(s, "secure", 1))).toMatchObject({ rcms: false, mdt: false, sip: "connected" });
  expect(snapshot(set(s, "secure", 2))).toMatchObject({ rcms: false, mdt: true });
  expect(snapshot(set(s, "secure", 3)).sip).toBe("failed");
  expect(last(set(set(s, "txService", true), "txFrequency", 118025, "rcms")).accepted).toBe(false);
  expect(last(set(set(s, "secure", 1), "txFrequency", 118025, "mdt")).accepted).toBe(false);
  expect(last(set(plug(s, "lan2"), "ip1", "10.1.2.3")).accepted).toBe(true);
  expect(snapshot(set(plug(s, "lan2"), "ip1", "10.1.2.3")).rcms).toBe(false);
});

test("timer boundaries: local save, service inactivity, boot and takeover", () => {
  const s = set(initial(), "txService", true);
  expect(tick(s, 59999).stored.txService).toBe(false);
  expect(tick(s, 60000).stored.txService).toBe(true);
  expect(tick(s, 599999).values.txService).toBe(true);
  expect(tick(s, 600000).values.txService).toBe(false);
  const reset = set(tick(s, 590000), "txVolume", 60);
  expect(tick(reset, 11000).values.txService).toBe(true);
  const boot = power(power(s));
  expect(snapshot(tick(boot, 999)).tx).toBe(false);
  expect(snapshot(tick(boot, 1000)).tx).toBe(true);
  const standby = initial({ values: { txMain: true, backupEnabled: true }, faults: { pa: true } });
  expect(snapshot(tick(standby, 499)).backup).toBe(false);
  expect(snapshot(tick(standby, 500)).backup).toBe(true);
  expect(snapshot(tick(plug(standby, "select"), 500)).backup).toBe(false);
  expect(snapshot(fault(tick(standby, 500), "pa", false)).backup).toBe(false);
});

test("RF delay, per-source timeout, release lockout and mute tail use simulated time", () => {
  const s = press(initial({ values: { txTimeout: 5, rfDelay: 100 } }));
  expect(snapshot(tick(s, 99)).keyed).toBe(false);
  expect(snapshot(tick(s, 100)).keyed).toBe(true);
  const late = tick(s, 8000);
  expect(snapshot(late)).toMatchObject({ timeout: true, keyed: false, audio: true });
  expect(late.events.find((e) => e.reason === "timeout")?.at).toBe(5000);
  expect(last(press(late)).accepted).toBe(false);
  expect(last(press(late, "rear")).accepted).toBe(false);
  expect(last(press(late, "rrc")).accepted).toBe(true);
  expect(snapshot(release(late)).timeout).toBe(false);
  expect(snapshot(tick(press(release(late)), 100)).keyed).toBe(true);
  const tail = release(tick(s, 200));
  expect(snapshot(tick(tail, 99)).audio).toBe(false);
  expect(snapshot(tick(tail, 100)).audio).toBe(true);
  const stuck = tick(initial({ values: { txTimeout: 5 }, faults: { stuck: true } }), 5000);
  expect(last(release(stuck)).accepted).toBe(false);
  expect(snapshot(fault(stuck, "stuck", false)).timeout).toBe(false);
});

test("repeater tail cancels on new signal and is not a long-running PTT loop", () => {
  const s = initial({
    values: {
      keySource: "Repeater",
      txFrequency: 130000,
      delayedKey: 2000,
      muteOnTx: false,
      rxBusy: "Open when busy",
    },
  });
  expect(snapshot(s)).toMatchObject({ keyed: true, audioInput: "IpTRx" });
  const silent = plug(s, "rxAnt");
  expect(snapshot(tick(silent, 1999)).keyed).toBe(true);
  expect(snapshot(tick(silent, 2000)).keyed).toBe(false);
  expect(snapshot(tick(plug(tick(silent, 1999), "rxAnt", true), 2000)).keyed).toBe(true);
});

test("lost keepalive, SIP reconnect, boot and power transitions are deterministic", () => {
  const s = fault(press(initial(), "rrc"), "keepalive");
  expect(snapshot(tick(s, 1999)).sip).toBe("connected");
  const lost = tick(s, 2000);
  expect(snapshot(lost)).toMatchObject({ keyed: false, sip: "failed" });
  const restored = fault(lost, "keepalive", false);
  expect(snapshot(restored).sip).toBe("connecting");
  expect(snapshot(tick(restored, 1000)).sip).toBe("connected");
  const off = plug(plug(plug(plug(initial(), "ac"), "dc"), "rxAc"), "rxDc");
  expect(snapshot(off)).toMatchObject({ tx: false, rx: false, sip: "disconnected", rcms: false });
  const on = plug(off, "ac", true);
  expect(snapshot(tick(on, 2000))).toMatchObject({ tx: true, sip: "connected", rx: false });
  expect(tick(on, 2000)).toStrictEqual(tick(tick(on, 777), 1223));
});

test("replay checks every before/after, origin, timer, sequence and scope; no PIN in JSON", () => {
  const start = initial({
    runId: "attempt",
    scenarioId: "training",
    values: { txTimeout: 5, txLevel: "Restricted" },
  });
  const s = release(tick(press(set(access(access(start, "7123"), "1881"), "txPower", 46)), 8000));
  const json = JSON.stringify(s.events);
  expect(json).not.toMatch(/pin"\s*:|7123|1881/);
  const observed: number[] = [];
  const replay = (events: unknown, now = s.now) =>
    radio.replayEvents(start, events, now, (after, e) => {
      expect(last(after)).toEqual(e);
      observed.push(after.now);
    });
  expect(replay(JSON.parse(json))).toStrictEqual(s);
  expect(observed).toEqual(s.events.map((e) => e.at));
  observed.length = 0;
  for (const patch of [
    { seq: 66 },
    { at: -1 },
    { runId: "old" },
    { scenarioId: "old" },
    { accepted: true },
    { after: 123 },
    { extra: "ignored" },
    { command: { ...s.events[0].command, pin: "test" } },
  ])
    expect(replay([{ ...s.events[0], ...patch }, ...s.events.slice(1)])).toBeNull();
  expect(replay(s.events.filter((e) => e.command.type !== "tick"))).toBeNull();
  expect(replay(s.events, 0)).toBeNull();
  expect(replay(fault(start, "pa").events)).toBeNull();
  expect(replay(null)).toBeNull();
  expect(observed).toEqual([]);
});

test("versioned hydration replays from trusted options only; missing state fields fail closed", () => {
  const start = initial({ runId: "run", scenarioId: "TST" });
  const live = press(tick(set(start, "txPower", 42), 301));
  const wire = JSON.parse(JSON.stringify(radio.serialize(live)));
  expect(radio.hydrate(start, wire)).toStrictEqual(live);
  for (const bad of [
    null,
    {},
    live,
    { ...wire, version: 0 },
    { ...wire, events: undefined },
    { ...wire, values: { txPower: 47 } },
    { ...wire, runId: "x" },
  ])
    expect(radio.hydrate(start, bad)).toBeNull();
});

test("TRxIP ties frequency, mute and alarm, but does not carry analog audio or bypass exercise locks", () => {
  const options = { connections: { link: false }, values: { txTrxIP: "192.0.2.11", rxTrxIP: "192.0.2.10" } };
  const s = initial(options);
  expect(snapshot(press(s)).muted).toBe(true);
  expect(set(s, "txFrequency", 118010).values.rxFrequency).toBe(118010);
  expect(last(set(initial({ ...options, allowed: ["txFrequency"] }), "txFrequency", 118010)).accepted).toBe(
    false,
  );
  expect(snapshot(fault(s, "pa")).alarms).toContainEqual(
    expect.objectContaining({ unit: "rx", id: "externalRx" }),
  );
  expect(snapshot(fault(plug(plug(s, "lan1"), "lan2"), "pa")).alarms.some((a) => a.unit === "rx")).toBe(
    false,
  );
});

test("shared antenna option and repeater isolation prevent impossible simultaneous operation", () => {
  const s = initial({ values: { sharedAntenna: true } });
  expect(snapshot(plug(s, "txAnt")).signal).toBe(false);
  expect(snapshot(press(s)).signal).toBe(false);
  expect(snapshot(initial({ values: { keySource: "Repeater", sharedAntenna: true } })).keyed).toBe(false);
  expect(snapshot(initial({ values: { keySource: "Repeater", txFrequency: 118005 } })).keyed).toBe(false);
});

test("exercise supply limits and output loss never increase configured power; GPIO follows key and select", () => {
  const s = initial({
    values: { txPower: 37, txAux6: "KeyOut", txTimeout: 5, txMain: true, backupEnabled: true },
  });
  expect(snapshot(press(s)).txAux6).toBe(true);
  expect(snapshot(press(fault(set(s, "txMain", false), "highSwr"))).watts).toBeLessThanOrEqual(
    snapshot(press(s)).watts,
  );
  expect(snapshot(plug(press(s), "aux")).txAux6).toBe(false);
  expect(snapshot(fault(s, "standbyTx")).txStandby).toBe(true);
  expect(snapshot(plug(fault(s, "standbyTx"), "select")).txStandby).toBe(false);
  const down = plug(plug(s, "ac"), "dc");
  expect(snapshot(tick(down, 500)).backup).toBe(true);
  expect(snapshot(tick(plug(down, "alarm"), 500)).backup).toBe(false);
});

test("PTT timeout reduction cannot silently extend an existing transmission", () => {
  const s = tick(press(initial()), 7000);
  const next = set(s, "txTimeout", 5);
  expect(snapshot(next)).toMatchObject({ timeout: true, keyed: false });
  expect(snapshot(set(next, "txTimeout", 0)).timeout).toBe(true);
  expect(snapshot(release(next)).timeout).toBe(false);
});

test("RTP and analogue contention respects first press, override and independent release", () => {
  const base = initial({ values: { txTimeout: 5 } });
  const a = press(press(base, "rrc"), "front");
  expect(snapshot(a).audioInput).toBe("VoIP");
  const b = press(press(base), "rrc");
  expect(snapshot(b).audioInput).toBe("Mic");
  expect(snapshot(set(b, "priority", "Coupling")).audioInput).toBe("VoIP");
  expect(snapshot(release(a, "rrc")).audioInput).toBe("Mic");
  const delayed = press(tick(press(base, "rrc"), 1000), "front");
  expect(snapshot(tick(delayed, 4000))).toMatchObject({ timeout: true, keyed: true, audioInput: "Mic" });
  expect(snapshot(tick(delayed, 5000))).toMatchObject({ timeout: true, keyed: false });
});

test("overlapping independent LAN subnets are unusable; secure SIP auth and jitter are separate effects", () => {
  const s = set(initial(), "ip2", "192.0.2.14");
  expect(snapshot(s).rcms).toBe(false);
  const auth = initial({ values: { secure: 3, sipAuth: true, recorder: true } });
  expect(snapshot(auth)).toMatchObject({ sip: "connected", rtp: true, recorder: true, maxSessions: 4 });
  expect(snapshot(set(auth, "jitterMs", 200, "trainer"))).toMatchObject({
    sip: "connected",
    rtp: false,
    recorder: false,
  });
});

test("ED-137 streams time out separately; over-limit calls are refused and disappearing sessions release PTT", () => {
  const ptt: Command = { type: "press", source: "rrc", key: "session:2" };
  const one = initial({ values: { maxSessions: 1, sessionDemand: 3 } });
  expect(last(transition(one, ptt)).accepted).toBe(false);
  const both = initial({ values: { maxSessions: 2, sessionDemand: 3, txTimeout: 5 } });
  expect(snapshot(both).sessions).toBe(2);
  const two = transition(tick(press(both, "rrc"), 1000), ptt);
  expect(last(two).accepted).toBe(true);
  const active = tick(two, 4000);
  expect(snapshot(active)).toMatchObject({ keyed: true, timeout: true, audioInput: "VoIP" });
  expect(snapshot(set(active, "maxSessions", 1)).keyed).toBe(false);
  expect(snapshot(tick(active, 1000)).keyed).toBe(false);
  expect(snapshot(transition(active, { ...ptt, type: "release" })).timeout).toBe(true);
  expect(snapshot(release(active, "rrc")).timeout).toBe(false);
});

test("RF delay precedes output, not KeyOut; fan/rail alerts escalate and clear cleanly", () => {
  const s = press(initial({ values: { rfDelay: 50, txAux6: "KeyOut" } }));
  expect(snapshot(s)).toMatchObject({ keyed: false, txAux6: true });
  expect(snapshot(tick(s, 50))).toMatchObject({ keyed: true, txAux6: true });
  const warm = set(s, "temperature", 60, "trainer");
  const ack = transition(warm, { type: "ack", key: "temperature", source: "rcms" });
  const hot = set(ack, "temperature", 86, "trainer");
  expect(snapshot(hot)).toMatchObject({ low: true, relay: true });
  expect(snapshot(hot).alarms.find((a) => a.id === "temperature")).toMatchObject({
    severity: "alarm",
    ack: false,
  });
  expect(snapshot(set(hot, "temperature", 45, "trainer")).alarms).toEqual([]);
});

test("stuck PTT and live PA faults cannot leave the carrier active; alarm companion stays tied to the cable", () => {
  const s = press(initial());
  const damaged = fault(s, "pa");
  expect(snapshot(damaged)).toMatchObject({ keyed: false, watts: 0, txAudio: false });
  expect(snapshot(fault(damaged, "pa", false)).keyed).toBe(false);
  expect(snapshot(plug(damaged, "link")).alarms.some((a) => a.id === "externalRx")).toBe(false);
});

test("front preset saves a configuration bank, restore is guarded, no action retrigger on power cycle", () => {
  const s = set(set(initial(), "txPower", 45), "txPreset", "Save user settings");
  const changed = set(s, "txPower", 43);
  const restored = set(changed, "txPreset", "Restore user settings");
  expect(restored.values.txPower).toBe(45);
  const factory = set(restored, "txPreset", "Restore factory settings");
  expect(factory.values.txPower).toBe(47);
  expect(last(set(initial({ allowed: ["txPreset"] }), "txPreset", "Restore factory settings")).accepted).toBe(
    false,
  );
  expect(last(set(initial(), "txPreset", "Restore user settings")).accepted).toBe(false);
});

test("replay in exercise mode never imports a synthetic privilege elevation prior to a locked setting", () => {
  const locked = initial({ allowed: ["txFrequency"], values: { txLevel: "Restricted" } });
  const other = initial({ values: { txLevel: "Restricted" } });
  const forged = set(access(other, "1881"), "txFrequency", 118005);
  expect(radio.replayEvents(locked, forged.events, 0)).toBeNull();
  expect(radio.replayEvents(locked, [], 60000)).toMatchObject({ values: { txLevel: "Restricted" } });
});

test("all stored-only values are inert in the live plant, even during main failure", () => {
  const base = initial({ values: { txMain: true, backupEnabled: true }, faults: { pa: true } });
  for (const p of radio.params.filter((p) => p.fidelity === "stored-only")) {
    const other =
      p.options?.find((o) => o !== p.default) ??
      (typeof p.default === "boolean" ? !p.default : typeof p.default === "number" ? p.min : "192.0.2.3");
    if (other === undefined || other === p.default || !radio.validValue(p, other)) continue;
    const changed = set(base, p.key, other);
    expect(snapshot(tick(changed, 1000)), p.key).toEqual(snapshot(tick(base, 1000)));
  }
});

test("local exercise power dials do not masquerade as student operations and never replay", () => {
  const off = set(initial(), "txOn", false, "trainer");
  expect(snapshot(off).tx).toBe(false);
  expect(snapshot(tick(set(off, "txOn", true, "trainer"), 1000)).tx).toBe(true);
  expect(radio.replayEvents(initial(), off.events, 0)).toBeNull();
  expect(last(set(initial(), "txOn", false)).accepted).toBe(false);
});

test("server replay refuses malformed or truncated traces, non-finite time, injected fields and trainer faults", () => {
  const s = initial({ scenarioId: "d", runId: "r" });
  const pending = set(s, "txPower", 45);
  expect(radio.replayEvents(s, pending.events, 60000)).toBeNull();
  for (const t of [Infinity, NaN, -1, 2.2]) expect(radio.replayEvents(s, [], t)).toBeNull();
  for (const patch of [
    { pin: "1881" },
    { unit: "invalid" },
    { ms: 99 },
    { source: "system" },
    { value: null },
    { type: "constructor" },
  ]) {
    const event = last(pending);
    expect(radio.replayEvents(s, [{ ...event, command: { ...event.command, ...patch } }], 0)).toBeNull();
  }
  expect(radio.replayEvents(s, Array(2049).fill(last(pending)), 0)).toBeNull();
  const q = transition(s, { type: "access", unit: "tx", source: "front", value: "4411", pin: "4411" });
  expect(JSON.stringify(q.events)).not.toContain("4411");
});

test("a no-op main view never blocks the independent service timer on the other unit", () => {
  const s = initial({ values: { txService: true, rxService: true } });
  const later = transition(tick(s, 200000), { type: "main", unit: "rx", source: "front" });
  expect(tick(later, 400000).values).toMatchObject({ txService: false, rxService: true });
  expect(tick(later, 600000).values.rxService).toBe(false);
});

test("channel memory writes only persist when returning to main or after a minute", () => {
  const s = set(initial(), "txFrequency", 118005);
  const save = transition(s, { type: "store", source: "front", unit: "tx", value: 2 });
  expect(save.channels.tx[1]).toBe(118005);
  expect(power(save).channels.tx[1]).toBe(118025);
  expect(power(tick(save, 60000)).channels.tx[1]).toBe(118005);
  expect(power(transition(save, { type: "main", source: "front", unit: "tx" })).channels.tx[1]).toBe(118005);
});

test("crossing multiple time boundaries is replayable for every step size", () => {
  const start = initial({ values: { txTimeout: 5, rfDelay: 100, rxService: true } });
  const s = press(set(start, "txPower", 43));
  const one = tick(s, 660000);
  let split = s;
  for (const delta of [10, 90, 4799, 101, 107, 200, 54700, 500000, 99993]) split = tick(split, delta);
  expect(split).toEqual(one);
  expect(radio.replayEvents(start, one.events, one.now)).toEqual(one);
});

test("catalog domains and all 3,040 mixed slots round trip losslessly", () => {
  const map = new Set<string>();
  for (let khz = 118000; khz < 137000; khz++) {
    const slot = radio.frequency(khz);
    if (slot) map.add(`${slot.hz}:${slot.bandwidth}`);
  }
  expect(map.size).toBe(3040);
  for (const p of radio.params) {
    if (p.min !== undefined && p.max !== undefined) {
      expect(radio.validValue(p, p.min), p.key).toBe(true);
      expect(radio.validValue(p, p.max), p.key).toBe(true);
      expect(radio.validValue(p, p.min - 1), p.key).toBe(false);
      expect(radio.validValue(p, NaN), p.key).toBe(false);
    }
    if (p.unit === "system" || p.group === "Access" || p.key.endsWith("Preset")) continue;
    const state = initial();
    const withValue = set(state, p.key, p.default);
    expect(last(withValue).accepted, p.key).toBe(true);
    expect(radio.replayEvents(state, withValue.events, 0)?.values[p.key], p.key).toEqual(p.default);
  }
});

test("trainer direct fault toggles are bounded, reversible and never mutate the initial fixture", () => {
  const s = initial();
  const copy = structuredClone(s);
  for (const id of radio.faultIds) {
    const failed = fault(s, id);
    expect(failed.faults[id]).toBe(true);
    expect(fault(failed, id, false).faults[id]).toBe(false);
  }
  for (const id of radio.connectors) {
    expect(plug(s, id).connections[id]).toBe(false);
    expect(plug(plug(s, id), id, true).connections[id]).toBe(true);
  }
  expect(s).toEqual(copy);
});

test("exercise replay survives JSONB field order, rejected attempts, repeated timer crossings and simultaneous edges", () => {
  const seed = initial({ runId: "p", scenarioId: "t", values: { txTimeout: 5, rxService: true } });
  let live = seed;
  for (let i = 1; i <= 12; i++) {
    live = press(live);
    live = tick(live, i * 1000);
    live = release(live);
    live = plug(live, "lan1", i % 2 === 0);
    live = plug(live, "lan2", i % 3 === 0);
    live = access(live, i % 2 ? "1881" : "1234");
    live = set(live, "txPower", 39 + i / 10);
    live = tick(live, 60000);
  }
  const trace = live.events.map((e) => Object.fromEntries(Object.entries(e).reverse()));
  expect(radio.replayEvents(seed, JSON.parse(JSON.stringify(trace)), live.now)).toStrictEqual(live);
});

test("ED137 per-stream input key cannot be used as an invisible RRC operator in exercises", () => {
  const s = initial({ allowed: [], values: { sessionDemand: 2 } });
  const cmd: Command = { source: "rrc", type: "press", key: "session:2" };
  expect(last(transition(s, cmd)).accepted).toBe(false);
});

test("hardware failure and restoration keep a stable active alarm until recovered at boot", () => {
  const failed = plug(plug(initial(), "ac"), "dc");
  const booting = plug(failed, "ac", true);
  expect(snapshot(booting).txBoot).toBe(true);
  expect(snapshot(booting).alarms.some((a) => a.id === "txPowerLoss")).toBe(true);
  expect(snapshot(tick(booting, 1000)).alarms.some((a) => a.id === "txPowerLoss")).toBe(false);
});

test("Table 37: SWR foldback is independent of relay selection; SIP alarm is opt-in", () => {
  const s = initial({
    values: { txMain: true, backupEnabled: true, alarmOnSwr: false },
    faults: { highSwr: true },
  });
  expect(snapshot(tick(s, 500))).toMatchObject({ low: true, backup: false, relay: false, txStandby: false });
  expect(snapshot(tick(set(s, "alarmOnSwr", true), 500))).toMatchObject({
    low: true,
    backup: true,
    relay: true,
    txStandby: true,
  });
  const missing = initial({ values: { rxMain: true }, faults: { sip: true } });
  expect(snapshot(missing).rxStandby).toBe(false);
  expect(snapshot(set(missing, "rxSipAlarm", true))).toMatchObject({ rxStandby: true, relay: true });
});

test("SNMP and TCP command routing checks the addressed unit, including BITE events", () => {
  const s = initial({ values: { rxSecure: 1 }, faults: { rxRf: true } });
  expect(last(transition(s, { type: "ack", source: "rcms", key: "rxRf" })).accepted).toBe(false);
  expect(last(transition(s, { type: "inspect", source: "mdt", key: "rxRf" })).accepted).toBe(false);
  expect(last(transition(s, { type: "inspect", source: "front", unit: "rx", key: "rxRf" })).accepted).toBe(
    true,
  );
});

test("no-path or service remote writes and timer events cannot smuggle false success", () => {
  const s = initial({ values: { rxService: true } });
  expect(last(set(s, "rxFrequency", 118025, "mdt")).accepted).toBe(false);
  expect(last(set(s, "txFrequency", 118025, "mdt")).accepted).toBe(true);
  const restored = tick(s, 600000);
  expect(last(set(restored, "rxFrequency", 118025, "mdt")).accepted).toBe(true);
  expect(last(transition(restored, { type: "tick", source: "front", ms: 100 })).accepted).toBe(false);
  expect(radio.replayEvents(s, [{ ...last(restored), at: 10 }], 600000)).toBeNull();
});

test("calibrated RSSI is a reading, not a way to invent a carrier or alter the actual detector threshold", () => {
  const s = initial({ values: { rssi: 15, sqMode: "RSSI", rssiThreshold: 20 } });
  expect(snapshot(s).sq).toBe(false);
  expect(snapshot(set(s, "rssiCalibration", 10))).toMatchObject({ measuredRssi: 25, sq: false });
  expect(snapshot(set(initial({ values: { rssi: -10 } }), "rssiCalibration", 10)).signal).toBe(false);
});

test("Table 76: repeater requires a distinct carrier, correct busy polarity and an unmuted line", () => {
  const v = {
    keySource: "Repeater",
    txFrequency: 130000,
    muteOnTx: false,
    rxBusy: "Open when busy",
    lineOut: true,
    priority: "Coupling",
  };
  const s = initial({ values: v });
  expect(snapshot(s)).toMatchObject({ keyed: true, txAudio: true, audioInput: "IpTRx" });
  expect(snapshot(press(s, "rrc")).audioInput).toBe("VoIP");
  const invalid: radio.Values[] = [
    { txFrequency: 118005 },
    { muteOnTx: true },
    { rxBusy: "Closed when busy" },
    { lineOut: false },
    { sharedAntenna: true },
  ];
  for (const patch of invalid) expect(snapshot(initial({ values: { ...v, ...patch } })).keyed).toBe(false);
});

test("AUX6 TXLOW is an input, not simultaneously a key output", () => {
  const s = fault(initial(), "lowInput");
  expect(snapshot(s).low).toBe(true);
  expect(snapshot(plug(s, "aux")).low).toBe(false);
  const out = set(s, "txAux6", "KeyOut");
  expect(snapshot(out).low).toBe(false);
  expect(snapshot(press(out)).txAux6).toBe(true);
});

test("silence on broken interconnect does not kill independent local RX loudspeaker", () => {
  const s = plug(initial(), "link");
  expect(snapshot(s)).toMatchObject({ speaker: true, line: false, rxBusy: false });
  expect(snapshot(plug(s, "headset")).audio).toBe(true);
});

test("SCT indicates simultaneous calls only, not an ordinary squelch opening", () => {
  const s = initial();
  expect(snapshot(s)).toMatchObject({ sq: true, sct: false });
  const calls = set(s, "simultaneousCalls", true, "trainer");
  expect(snapshot(calls).sct).toBe(true);
  expect(snapshot(plug(calls, "rxAnt")).sct).toBe(false);
  expect(snapshot(set(calls, "disableSct", true)).sct).toBe(false);
  expect(snapshot(plug(plug(calls, "lan1"), "lan2")).sct).toBe(false);
});

test("alarm changeovers reset the takeover deadline when a different main fails", () => {
  const s = initial({
    values: { txMain: true, rxMain: true, backupEnabled: true },
    connections: { link: false },
    faults: { pa: true },
  });
  const changed = fault(fault(tick(s, 450), "rxRf"), "pa", false);
  expect(snapshot(tick(changed, 50)).backup).toBe(false);
  expect(snapshot(tick(changed, 500)).backup).toBe(true);
});

test("a service-mode front panel has visibility but does not open secured remote reads", () => {
  const s = initial({ values: { rxService: true, rxSecure: 1 }, faults: { rxRf: true } });
  expect(last(transition(s, { type: "inspect", key: "rxRf", source: "mdt" })).accepted).toBe(false);
});
