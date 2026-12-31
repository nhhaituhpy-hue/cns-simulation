import { permitsCommand } from "./workstations";
import {setCable} from "./cables";
import type { Command, Event, Source, State, Unit, Value, Values } from "./engine-types";
import { params, levels, connectors, faultIds, units, validValue } from "./engine-catalog";
import { edit, drop, save, settle, verifies } from "./engine-state";
import { network, snapshot, streams } from "./engine-view";

const fields: Record<Command["type"], string[]> = {
  set: ["unit", "key", "value"],
  power: ["unit", "ms"],
  press: ["unit", "key"],
  release: ["unit", "key"],
  ack: ["unit", "key"],
  recall: ["unit", "value"],
  store: ["unit", "value", "key"],
  access: ["unit", "value", "pin"],
  main: ["unit"],
  inspect: ["unit", "key"],
  tick: ["ms"],
  connect: ["unit", "key", "value", "end"],
  fault: ["key", "value"],
};
const inputs: Source[] = ["front", "rear", "mdt", "rcms", "rrc", "system", "trainer", "diagram"];
export function record(x: unknown): x is Record<string, unknown> {
  return !!x && typeof x === "object" && !Array.isArray(x);
}
export function isCommand(x: unknown): x is Command {
  if (
    !record(x) ||
    typeof x.type !== "string" ||
    !Object.hasOwn(fields, x.type) ||
    !inputs.some((i) => i === x.source)
  )
    return false;
  const allowed = Object.entries(fields).find(([key]) => key === x.type)?.[1] ?? [];
  if (Object.hasOwn(x, "operatorPanel") &&
    (x.source !== "rrc" || (x.operatorPanel !== "rrc" && x.operatorPanel !== "vcs"))) return false;
  if (Object.keys(x).some((k) => k !== "source" && k !== "type" && k !== "operatorPanel" && !allowed.includes(k))) return false;
  if (x.end !== undefined && (x.type!=="connect" || x.source!=="rear" || x.unit!==undefined || typeof x.end!=="string" || !["tx","rx","psu"].includes(x.end)))return false;
  if (x.unit !== undefined && x.unit !== "tx" && x.unit !== "rx") return false;
  if (x.key !== undefined && (typeof x.key !== "string" || x.key.length > 96)) return false;
  if (x.pin !== undefined && typeof x.pin !== "string") return false;
  if (x.ms !== undefined && (typeof x.ms !== "number" || x.ms < 0 || !Number.isSafeInteger(x.ms)))
    return false;
  const v = x.value;
  return (
    v === undefined ||
    typeof v === "boolean" ||
    (typeof v === "string" && v.length <= 96) ||
    (typeof v === "number" && Number.isFinite(v))
  );
}
export function log(
  s: State,
  c: Command,
  accepted: boolean,
  reason: string,
  before?: Value,
  after?: Value,
): State {
  const command = { ...c };
  delete command.pin;
  if (command.type === "access" && !levels.includes(String(command.value))) delete command.value;
  const e: Event = {
    seq: s.events.length + 1,
    at: s.now,
    runId: s.runId,
    scenarioId: s.scenarioId,
    command,
    accepted,
    reason,
  };
  if (before !== undefined) e.before = before;
  if (after !== undefined) e.after = after;
  return { ...s, events: [...s.events, e] };
}
const operatorKeys = [
  "txFrequency",
  "rxFrequency",
  "txStandby",
  "rxStandby",
  "squelch",
  "txVolume",
  "rxVolume",
  "speakerVolume",
  "voipVolume",
  "sidetoneLevel",
  "txLow",
];
function routeError(s: State, u: Unit, source: Source, level: number, readOnly = false) {
  const view = snapshot(s),
    v = s.values,
    n = network(s);
  if (!view[u]) return "power-off";
  if (levels.indexOf(String(v[u + "Level"])) < level) return "access-level";
  if (source === "front") return;
  if (!readOnly && v[u + "Service"]) return "service-mode";
  if (!(u === "tx" ? n.txNet : n.rxNet)) return "lan-offline";
  const secure = u === "tx" ? v.secure : v.rxSecure;
  if (source === "rcms")
    return secure !== 0 ? "secure-snmp" : !view.rcms || v[u + "Snmp"] !== 161 ? "rcms-offline" : undefined;
  if (source === "mdt")
    return secure === 1 || secure === 3
      ? "secure-tcp"
      : !view.mdt || v[u + "Tcp"] !== 3008
        ? "mdt-offline"
        : undefined;
  if (source === "rrc")
    return view.sip !== "connected" || v[u + "Protocol"] !== "ED137"
      ? "sip-offline"
      : !view.rtp
        ? "rtp-offline"
        : undefined;
  return "source";
}
function change(s: State, u: Unit, key: string, value: Value, source: Source) {
  s.values[key] = value;
  if (source === "front") {
    s.dirty[u] = true;
    s.last[u] = s.now;
  } else s.stored[key] = value;
}
function preset(s: State, u: Unit, value: Value, source: Source) {
  const fields = params.filter(
    (p) => p.unit === u && p.group !== "Access" && !p.key.endsWith("Preset") && !p.key.endsWith("Service"),
  );
  if (value === "Save user settings") {
    const copy: Values = {};
    for (const p of fields) copy[p.key] = s.values[p.key];
    s.savedPreset[u] = copy;
  } else if (value !== "No change") {
    if (s.allowed) return "exercise-lock"; // a bulk reset must not bypass the per-field allowlist
    const user = s.savedPreset[u];
    if (value === "Restore user settings" && !user) return "empty-preset";
    for (const p of fields)
      change(s, u, p.key, value === "Restore user settings" && user ? user[p.key] : p.default, source);
  }
}
// replayAccess is internal to the verifier; it encodes a simulated outcome,
// not an application login. Public transition always checks the local entry.
export function dispatch(s: State, c: Command, replayAccess?: boolean, legacyAck = false): State {
  if (!isCommand(c)) return log(s, { type: "inspect", source: "system" }, false, "invalid-command");
  if (!permitsCommand(s.allowedPanels, c)) return log(s, c, false, "workstation-lock");
  const { source, unit: u, type, key = "", value } = c;
  const d = edit(s),
    v = d.values,
    view = snapshot(s);
  const denied = (reason: string) => log(s, c, false, reason);
  const allowed = (id: string) => !s.allowed || s.allowed.includes(id);
  function done(before?: Value, after?: Value, reason = "ok") {
    if (source === "front" && u) d.last[u] = s.now;
    settle(d, view);
    return log(d, c, true, reason, before, after);
  }
  switch (type) {
    case "power": {
      if (source !== "front" || !u) return denied("source");
      if (!allowed(type)) return denied("exercise-lock");
      if ((c.ms ?? 0) < 2000) return denied("hold-2s");
      if (view[u === "tx" ? "txSource" : "rxSource"] === "OFF") return denied("no-supply");
      d.on[u] = !s.on[u];
      d.stored[u + "On"] = v[u + "On"] = d.on[u];
      d.boot[u] = d.on[u] ? s.now + 1000 : 0;
      return done(s.on[u], d.on[u]);
    }
    case "main": {
      if (source !== "front" || !u || !view[u]) return denied("front-only");
      save(d, u);
      return done(s.dirty[u], false, "main");
    }
    case "access": {
      if (!u || source !== "front") return denied("front-only");
      if (!allowed(type)) return denied("exercise-lock");
      if (!view[u]) return denied("power-off");
      if (typeof value !== "string" || !levels.includes(value)) return denied("invalid-level");
      if (!(replayAccess ?? verifies(s, c.pin))) return denied("pin");
      change(d, u, u + "Level", value, source);
      return done(s.values[u + "Level"], value);
    }
    case "set": {
      const p = params.find((item) => item.key === key);
      if (!p || !validValue(p, value)) return denied("invalid-value");
      if (u && u !== p.unit) return denied("unit");
      if (p.group === "Access") return denied("use-access");
      if (p.unit === "system") {
        if (source !== "trainer") return denied("trainer-only");
        if (key === "txOn" || key === "rxOn") {
          const unit = key === "txOn" ? "tx" : "rx";
          if (value !== d.on[unit]) d.boot[unit] = value ? d.now + 1000 : 0;
          d.on[unit] = !!value;
        }
        if(key==="sharedAntenna" && v[key]!==value)setCable(d,"rxAnt",d.connections.rxAnt);
        d.stored[key] = v[key] = value;
        return done(s.values[key], value);
      }
      if (!allowed(key)) return denied("exercise-lock");
      if (source === "rrc" && !operatorKeys.includes(key)) return denied("rrc-control");
      const err = routeError(s, p.unit, source, p.level);
      if (err) return denied(err);
      if (source === "front" && key.endsWith("Frequency") && v[p.unit + "Single"])
        return denied("single-channel");
      if (key.endsWith("Service") && source !== "front") return denied("front-only");
      if (key.endsWith("Preset")) {
        const error = preset(d, p.unit, value, source);
        if (error) return denied(error);
      }
      if (key.endsWith("Frequency") && view.trxIP) {
        const peer = p.unit === "tx" ? "rx" : "tx";
        if (
          !allowed(peer + "Frequency") ||
          v[peer + "Service"] ||
          v[peer + "Single"] ||
          routeError(s, peer, source, p.level)
        )
          return denied("trx-peer-locked");
        change(d, peer, peer + "Frequency", value, source);
        d.open = false;
      }
      change(d, p.unit, key, value, source);
      if (key === "sqMode" || key === "squelch" || key.endsWith("Threshold") || key === "rxFrequency")
        d.open = false;
      return done(s.values[key], value);
    }
    case "store":
    case "recall": {
      if (!allowed(type)) return denied("exercise-lock");
      if (type === "store" && source === "rrc") return denied("rrc-control");
      if (
        typeof value !== "number" ||
        !Number.isInteger(value) ||
        value < 1 ||
        value > 100 ||
        (key && key !== "clear")
      )
        return denied("channel");
      const targets = u ? [u] : units;
      const prior: Value[] = [],
        next: Value[] = [];
      for (const target of targets) {
        const err = routeError(s, target, source, type === "store" ? 1 : 0);
        if (err) return denied(err);
        const id = target + "Frequency",
          index = value - 1,
          channel = s.channels[target][index];
        if (type === "recall") {
          if (source === "front" && v[target + "Single"]) return denied("single-channel");
          if (!channel) return denied("empty-channel");
          if (view.trxIP && u) {
            const peer = u === "tx" ? "rx" : "tx";
            if (v[peer + "Service"] || v[peer + "Single"] || routeError(s, peer, source, 0))
              return denied("trx-peer-locked");
            change(d, peer, peer + "Frequency", channel, source);
            d.open = false;
          }
          if (view.trxIP && !u && next.length && next[0] !== channel) return denied("trx-channel-conflict");
          prior.push(v[id]);
          next.push(channel);
          change(d, target, id, channel, source);
          if (target === "rx") d.open = false;
        } else {
          const hz = key === "clear" ? 0 : Number(v[id]);
          prior.push(channel);
          next.push(hz);
          d.channels[target] = [...s.channels[target]];
          d.channels[target][index] = hz;
          if (source === "front") {
            d.last[target] = d.now;
            d.dirty[target] = true;
          } else {
            d.storedChannels[target] = [...s.storedChannels[target]];
            d.storedChannels[target][index] = hz;
          }
        }
      }
      return done(u ? prior[0] : prior.join("/"), u ? next[0] : next.join("/"));
    }
    case "connect": {
      if (
        source !== "rear" &&
        source !== "trainer" &&
        !(source === "front" && ["mic", "headset"].includes(key))
      )
        return denied("source");
      if (!allowed(key)) return denied("exercise-lock");
      if (!connectors.includes(key) || typeof value !== "boolean") return denied("connector");
      if(!setCable(d,key,value,c.end))return denied("connector");
      return done(s.connections[key], d.connections[key]);
    }
    case "fault": {
      if (source !== "trainer") return denied("trainer-only");
      if (!faultIds.includes(key) || typeof value !== "boolean") return denied("fault");
      d.faults[key] = value;
      if (key === "stuck" && !value) drop(d, "front");
      return done(s.faults[key], value);
    }
    case "press":
    case "release": {
      if (u === "rx" || !["front", "rear", "rrc"].includes(source)) return denied("source");
      if (key && (source !== "rrc" || !/^session:[1-4]$/.test(key))) return denied("invalid-session");
      const session = key ? Number(key.slice(-1)) : 1;
      if (session > 1 && s.allowed) return denied("single-panel");
      const input = source === "rrc" ? streams[session - 1] : source;
      if (type === "release") {
        if (s.held[input] === undefined) return denied("not-held");
        if (source === "front" && s.faults.stuck) return denied("stuck");
        drop(d, input);
        if (source === "front") d.last.tx = d.now;
        return done(true, false);
      }
      if (!view.tx || view.txStandby || s.faults.modulator || s.faults.txLo || s.faults.phase || s.faults.pa)
        return denied("tx-unavailable");
      if (source === "rrc") {
        const err = routeError(s, "tx", source, 0);
        if (err) return denied(err);
        if (session > view.sessions) return denied("session-limit");
      } else {
        if (s.expired.front || s.expired.rear || s.expired.system) return denied("release-required");
        if (source === "front" && !String(v.keySource).includes("Mic")) return denied("key-source");
        if (
          source === "rear" &&
          (v.txService || !s.connections.rem || !s.connections.rem2 || v.keySource === "Mic" || v.keySource === "Repeater")
        )
          return denied("key-source");
      }
      if (s.held[input] !== undefined) return denied(s.expired[input] ? "release-required" : "already-held");
      d.held[input] = s.now;
      if (source === "front") d.last.tx = d.now;
      return done(false, true);
    }
    case "inspect":
    case "ack": {
      // Rev. 21 pp.151,222: BITE displays failures; only RCMS documents ACK.
      // Rack-only v1 assignments retain their explicit TST control off the LCD.
      const localExercise = source === "front" && s.allowedPanels?.includes("rack") && !s.allowedPanels.includes("rcms");
      if (type === "ack" && source !== "rcms" && !localExercise && !legacyAck) return denied("source");
      if (!key) return denied("missing-id");
      if (source === "diagram" && type === "inspect") return done(undefined, key);
      const alarm = view.alarms.find((a) => a.id === key);
      if (!alarm) return denied("inactive");
      const target =
        alarm.unit === "rx"
          ? "rx"
          : alarm.unit === "tx" || alarm.unit === "psu"
            ? "tx"
            : (u ?? (view.tx ? "tx" : "rx"));
      if (u && u !== target) return denied("unit");
      if (source === "front") {
        const err = routeError(s, target, source, 2);
        if (err) return denied(err);
        d.last[target] = s.now;
      } else if (source === "rcms" || source === "mdt") {
        if (!view[source]) return denied("management-offline");
        if (view[target]) {
          const err = routeError(s, target, source, 0, type === "inspect");
          if (err) return denied(err);
        }
        if (v[target + "Service"] && type === "ack") return denied("service-mode");
      } else return denied("source");
      if (type === "inspect") return done(undefined, key);
      if (alarm.ack) return denied("acknowledged");
      d.ack = [...s.ack, key];
      return done(false, true);
    }
    case "tick":
      return denied("invalid-tick");
  }
}
