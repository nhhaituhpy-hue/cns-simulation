export * from "./engine-types";
export * from "./engine-frequency";
export * from "./engine-catalog";
export { initial } from "./engine-state";
export { snapshot } from "./engine-view";

import { permitsCommand } from "./workstations";
import type { Command, State, Event } from "./engine-types";
import { units } from "./engine-catalog";
import { dispatch, isCommand, log, record } from "./engine-commands";
import { snapshot, sources } from "./engine-view";
import { edit, save, settle } from "./engine-state";

// Use deadlines, not polling steps. A slow tab, a fast-forward and a replay
// crossing the same edges must produce the exact same evidence.
function nextEdge(s: State) {
  let at = Infinity,
    reason = "";
  function offer(time: number | null, label: string) {
    if (time !== null && time > s.now && time < at) {
      at = time;
      reason = label;
    }
  }
  const timeout = Number(s.values.txTimeout) * 1000;
  for (const source of sources) {
    const held = s.held[source];
    if (held !== undefined && !s.expired[source]) {
      if (timeout) offer(held + timeout, "timeout");
      offer(held + Number(s.values.rfDelay), "rf-delay");
    }
  }
  for (const u of units) {
    offer(s.boot[u], u + "-ready");
    if (s.dirty[u]) offer(s.last[u] + 60000, u + "-save");
    if (s.values[u + "Service"]) offer(s.last[u] + 600000, u + "-normal");
  }
  offer(s.tailAt, "repeater-release");
  offer(s.muteUntil, "unmute");
  offer(s.backupAt, "backup");
  offer(s.sipAt, "sip-ready");
  offer(s.keepaliveAt, "keepalive");
  return { at, reason };
}
function edge(s: State, at: number, reason: string) {
  const d = edit(s);
  d.now = at;
  for (const u of units) {
    if (d.dirty[u] && at >= d.last[u] + 60000) save(d, u);
    if (d.values[u + "Service"] && at >= d.last[u] + 600000)
      d.stored[u + "Service"] = d.values[u + "Service"] = false;
  }
  settle(d, snapshot(s));
  return log(d, { type: "tick", source: "system", ms: 0 }, true, reason);
}
export function transition(s: State, c: Command): State {
  if (
    !isCommand(c) ||
    c.type !== "tick" ||
    c.source !== "system" ||
    c.ms === undefined ||
    !Number.isSafeInteger(s.now + c.ms)
  )
    return dispatch(s, c);
  const end = s.now + c.ms;
  while (true) {
    const { at, reason } = nextEdge(s);
    if (at > end) return end === s.now ? s : { ...s, now: end };
    s = edge(s, at, reason);
  }
}
function exact(actual: unknown, expected: unknown): boolean {
  if (actual === expected) return true;
  if (!record(actual) || !record(expected)) return false;
  return (
    Object.keys(actual).length === Object.keys(expected).length &&
    Object.keys(expected).every((k) => Object.hasOwn(actual, k) && exact(actual[k], expected[k]))
  );
}
// Replay only from the caller's trusted initial conditions. Never import client
// values, alarm histories or timer queues. Generated ticks cannot be skipped.
export function replayEvents(
  start: State,
  events: unknown,
  now: number,
  onEvent?: (stateAfter: State, event: Event) => void,
): State | null {
  if (
    start.version !== 1 ||
    start.events.length ||
    start.now !== 0 ||
    !Array.isArray(events) ||
    events.length > 2048 ||
    !Number.isSafeInteger(now) ||
    now < 0
  )
    return null;
  const run = (notify?: typeof onEvent) => {
    let state = start;
    for (const raw of events) {
      if (
        !record(raw) ||
        typeof raw.at !== "number" ||
        !Number.isSafeInteger(raw.at) ||
        raw.at < state.now ||
        raw.at > now ||
        typeof raw.accepted !== "boolean" ||
        !isCommand(raw.command)
      )
        return null;
      const cmd = raw.command;
      if ("pin" in cmd || cmd.source === "trainer" || cmd.type === "fault") return null;
      if (!permitsCommand(start.allowedPanels, cmd)) return null;
      const { at, reason } = nextEdge(state);
      if (raw.at >= at) {
        if (raw.at !== at) return null;
        state = edge(state, at, reason);
      } else {
        if (cmd.source === "system" || cmd.type === "tick") return null;
        const before = { ...state, now: raw.at };
        state = dispatch(before, cmd);
        // Older v1 journals included front/MDT acknowledgements. Recompute
        // all old route checks and require the exact event, never trust a flag.
        if (!start.handover && cmd.type === "ack" && !exact(raw, state.events.at(-1)))
          state = dispatch(before, cmd, undefined, true);
        // Access is a local exercise action, not a remote authentication proof.
        // Compare both possible PIN-free outcomes without trusting accepted/reason.
        if (cmd.type === "access" && !exact(raw, state.events.at(-1))) state = dispatch(before, cmd, true);
      }
      const e = state.events[state.events.length - 1];
      if (!exact(raw, e)) return null;
      notify?.(state, e);
    }
    return nextEdge(state).at <= now ? null : { ...state, now };
  };
  const verified = run();
  // A second bounded pass avoids retaining quadratic snapshots or exposing
  // partial matches to the rubric for malformed submissions.
  if (verified && onEvent) run(onEvent);
  return verified;
}

// Versioned event envelope for exercise resume. The trusted scenario is supplied
// separately; credentials, runtime objects and user-provided final states never hydrate.
export function serialize(s: State) {
  return { version: s.version, runId: s.runId, scenarioId: s.scenarioId, now: s.now, events: s.events };
}
export function hydrate(start: State, payload: unknown): State | null {
  if (
    !record(payload) ||
    payload.version !== 1 ||
    payload.runId !== start.runId ||
    payload.scenarioId !== start.scenarioId ||
    typeof payload.now !== "number" ||
    Object.keys(payload).length !== 5
  )
    return null;
  return replayEvents(start, payload.events, payload.now);
}
