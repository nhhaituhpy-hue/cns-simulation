import {attached} from "./cables";
import type { Options, State, Flags, Snapshot, Unit, KeyInput, Values } from "./engine-types";
import { params, validValue, connectors, faultIds, units } from "./engine-catalog";
import { frequency } from "./engine-frequency";
import { snapshot, supply, sources, streams } from "./engine-view";

// A scenario may replace the training PIN in memory. JSON/clones omit the symbol;
// a lost verifier must never silently fall back to the default PIN.
const verifier = Symbol("training-access");
type Live = State & { [verifier]?: (entry: string) => boolean };
export function verifies(s: Live, entry?: string) {
  return entry !== undefined && (s.customPin ? s[verifier]?.(entry) === true : entry === "1881");
}
function flags(keys: string[], base: boolean, input?: Flags): Flags {
  return Object.fromEntries(keys.map((k) => [k, typeof input?.[k] === "boolean" ? input[k] : base]));
}
function channels() {
  return Array.from({ length: 100 }, (_, i) => 118000 + 25 * i);
}
export function initial(o: Options = {}): State {
  const values: Values = {};
  for (const p of params) {
    const v = o.values?.[p.key];
    values[p.key] = validValue(p, v) ? v : p.default;
  }
  const pin = o.pin;
  const s: Live = {
    version: 1,
    now: 0,
    runId: o.runId ?? "TST",
    scenarioId: o.scenarioId ?? "free",
    values,
    stored: { ...values },
    connections: flags(connectors, true, o.connections),
    faults: flags(faultIds, false, o.faults),
    customPin: pin !== undefined,
    events: [],
    history: [],
    channels: { tx: channels(), rx: channels() },
    storedChannels: { tx: channels(), rx: channels() },
    held: {},
    expired: {},
    savedPreset: {},
    on: { tx: !!values.txOn, rx: !!values.rxOn },
    boot: { tx: 0, rx: 0 },
    last: { tx: 0, rx: 0 },
    dirty: { tx: false, rx: false },
    started: { tx: 0, rx: 0 },
    ack: [],
    open: false,
    backupAt: null,
    backupUnit: null,
    sipAt: null,
    tailAt: null,
    muteUntil: 0,
    keepaliveAt: null,
  };
  if (pin !== undefined) s[verifier] = (entry) => /^\d{1,4}$/.test(entry) && entry === pin;
  if (o.allowed) s.allowed = [...o.allowed];
  if (o.allowedPanels) s.allowedPanels = [...o.allowedPanels];
  settle(s);
  return s;
}
export function edit(s: State): State {
  return {
    ...s,
    values: { ...s.values },
    stored: { ...s.stored },
    connections: { ...s.connections },
    ...(s.plugs?{plugs:{...s.plugs}}:{}),
    faults: { ...s.faults },
    channels: { ...s.channels },
    storedChannels: { ...s.storedChannels },
    on: { ...s.on },
    last: { ...s.last },
    dirty: { ...s.dirty },
    held: { ...s.held },
    expired: { ...s.expired },
    boot: { ...s.boot },
    started: { ...s.started },
    savedPreset: { ...s.savedPreset },
  };
}
export function save(s: State, u: Unit) {
  for (const p of params) if (p.unit === u) s.stored[p.key] = s.values[p.key];
  s.storedChannels[u] = s.channels[u];
  s.dirty[u] = false;
}
export function drop(s: State, key: KeyInput) {
  delete s.held[key];
  delete s.expired[key];
}
function register(s: State, old: Snapshot | undefined, view: Snapshot) {
  const before = old?.alarms ?? [];
  const history: State["history"] = [];
  for (const alarm of before)
    if (!view.alarms.some((a) => a.id === alarm.id && a.severity === alarm.severity)) {
      history.push({ at: s.now, alarm, status: "cleared" });
      s.ack = s.ack.filter((id) => id !== alarm.id);
    }
  for (const alarm of view.alarms) {
    const prev = before.find((a) => a.id === alarm.id && a.severity === alarm.severity);
    if (!prev) history.push({ at: s.now, alarm: { ...alarm, ack: false }, status: "active" });
    else if (alarm.ack && !prev.ack) history.push({ at: s.now, alarm, status: "ack" });
  }
  if (history.length) s.history = [...s.history, ...history];
}
// Called on a fresh draft only. All physical edges, including power and network
// loss, are processed identically for a command, timer, and initial condition.
export function settle(s: State, old?: Snapshot) {
  const v = s.values,
    c = s.connections,
    f = s.faults;
  const p = supply(s);
  for (const u of units) {
    const key = u === "tx" ? "txSource" : "rxSource";
    if (!s.on[u] || p[key] === "OFF") {
      s.boot[u] = 0;
      if (s.dirty[u]) for (const param of params) if (param.unit === u) v[param.key] = s.stored[param.key];
      s.channels[u] = s.storedChannels[u];
      s.dirty[u] = false;
      v[u + "Service"] = s.stored[u + "Service"] = false;
    } else if (old && old[key] === "OFF") s.boot[u] = s.now + 1000;
    if (old && !old[u] && p[u] && s.boot[u] <= s.now) s.started[u] = s.last[u] = s.now;
  }
  s.keepaliveAt = f.keepalive ? (s.keepaliveAt ?? s.now + 2000) : null;
  let b = snapshot(s);
  if (b.sip === "failed" || b.sip === "disconnected") s.sipAt = null;
  else if (old && (old.sip === "failed" || old.sip === "disconnected"))
    s.sipAt = s.now + 1000 + Number(v.delayMs);
  b = snapshot(s);
  const eligible = (u: Unit) =>
    v[u + "Main"] && v[u + "PullUp"] && attached(s, "aux", u) &&
    b.alarms.some((a) => a.unit === u && a.severity === "alarm");
  const failedMain = s.backupUnit && eligible(s.backupUnit) ? s.backupUnit : units.find(eligible);
  const target = v.backupEnabled && c.alarm && c.select && failedMain ? failedMain : null;
  if (target !== s.backupUnit) {
    s.backupAt = target ? s.now + 500 : null;
    s.backupUnit = target;
  }
  if (!b.tx || b.txStandby || f.pa || f.modulator || f.txLo || f.phase) {
    s.held = {};
    s.expired = {};
    s.tailAt = null;
  } else {
    if (!c.rem || !c.rem2 || v.txService || v.keySource === "Mic" || v.keySource === "Repeater") drop(s, "rear");
    for (const [index, k] of streams.entries())
      if (index >= b.sessions || !b.rtp || v.txService || !b.txNet) drop(s, k);
    if (!String(v.keySource).includes("Mic")) drop(s, "front");
    if (f.stuck && String(v.keySource).includes("Mic")) s.held.front ??= s.now;
    if (
      v.keySource !== "Repeater" ||
      v.muteOnTx ||
      !v.lineOut ||
      v.rxBusy !== "Open when busy" ||
      !["Auto", "IpTRx"].includes(String(v.audioSource)) ||
      v.sharedAntenna ||
      frequency(Number(v.txFrequency))?.hz === frequency(Number(v.rxFrequency))?.hz ||
      !c.link ||
      v.txService ||
      !b.rx ||
      b.rxStandby
    ) {
      s.tailAt = null;
      drop(s, "system");
    } else if (!b.rxBusy && b.sq) {
      // Table 76: open contact on busy
      s.tailAt = null;
      s.held.system ??= s.now;
    } else if (s.held.system !== undefined) {
      s.tailAt ??= s.now + Number(v.delayedKey);
      if (s.now >= s.tailAt) {
        drop(s, "system");
        s.tailAt = null;
      }
    }
  }
  const timeout = Number(v.txTimeout) * 1000;
  for (const k of sources) {
    const held = s.held[k];
    if (timeout && held !== undefined && s.now >= held + timeout) {
      s.expired[k] = true;
      if (!streams.includes(k))
        for (const analogue of ["rear", "front", "system"] as const)
          if (s.held[analogue] !== undefined) s.expired[analogue] = true;
    }
  }
  b = snapshot(s);
  if (old?.keyed && !b.keyed && old.muted && b.rx) s.muteUntil = s.now + Number(v.muteDelay);
  if (!b.rx) s.muteUntil = 0;
  s.open = b.sq && !!v.squelch;
  register(s, old, b);
}
