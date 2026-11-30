import type { Dvor1150aConfig, Dvor1150aSnapshot, DvorTransmitterId, DvorMonitorId } from "./config-types";
import { DVOR_MONITOR_IDS, DVOR_TRANSMITTER_IDS } from "./config-types";
import { buildDvor1150aSnapshot, hasDvorTransmitterRfOutput } from "./engine";

export interface DvorProtectionState {
  phase: "monitoring" | "cold-transfer" | "restart-wait" | "lockout";
  remaining: number;
  alarmElapsed: number;
  restartAttempts: number;
  /** Transmitter selected when the transfer or restart deadline was committed. */
  target: DvorTransmitterId | null;
  /** Automatic routing remains authoritative until an operator selects a route. */
  automaticRoute: boolean;
  /** Protection shut down the station; not a transfer delay or an operator OFF. */
  monitorShutdown: boolean;
}

export function initialDvorProtectionState(): DvorProtectionState {
  return { phase: "monitoring", remaining: 0, alarmElapsed: 0, restartAttempts: 0, target: null, automaticRoute: false, monitorShutdown: false };
}

export function resetDvorProtectionRouting(state: DvorProtectionState): DvorProtectionState {
  return { ...initialDvorProtectionState(), monitorShutdown: state.monitorShutdown };
}

export function clearDvorMonitorShutdownAfterRf(state: DvorProtectionState, snapshot: Dvor1150aSnapshot): DvorProtectionState {
  if (!state.monitorShutdown) return state;
  const active = snapshot.voting.activeTransmitter;
  // Selecting a relay, attempting a restart, or driving a dummy load isn't RF recovery.
  return active && hasDvorTransmitterRfOutput(snapshot.effectiveTransmitters[active])
    ? { ...state, monitorShutdown: false } : state;
}

export function adoptDvorProtectionRoute(state: DvorProtectionState): DvorProtectionState {
  // Selecting Main without moving RF transfers ownership, not alarm timing.
  return state.automaticRoute ? { ...state, automaticRoute: false } : state;
}

export function isDvorProtectionInhibited(state: DvorProtectionState): boolean {
  return state.phase !== "monitoring" && state.remaining > 0;
}

function transmitterAvailable(config: Dvor1150aConfig, id: DvorTransmitterId): boolean {
  return config.transmitters[id].enabled && !config.transmitters[id].faults.disabled
    && !(id === "tx2" && config.station.transmitterConfig === "Single Transmitter");
}

function restartTarget(config: Dvor1150aConfig, main: DvorTransmitterId | null) {
  return main && transmitterAvailable(config, main) ? main
    : DVOR_TRANSMITTER_IDS.find(id => transmitterAvailable(config, id));
}

/** Cancel a queued start, not the RF inhibit that was committed with it. */
export function cancelDvorProtectionStart(state: DvorProtectionState): DvorProtectionState {
  if (state.phase !== "cold-transfer" && state.phase !== "restart-wait") return state;
  return { ...state, phase: "lockout", target: null };
}

export function applyDvorProtectionOff(
  state: DvorProtectionState, id: DvorTransmitterId,
): DvorProtectionState {
  return id === state.target ? cancelDvorProtectionStart(state) : state;
}

function protectionDelay(config: Dvor1150aConfig, snapshot: Dvor1150aSnapshot, excluded: readonly DvorMonitorId[]): number {
  const installed = DVOR_MONITOR_IDS.filter(id => (id === "mon1" || config.station.monitorConfig === "Dual Monitors") && !excluded.includes(id));
  if (!installed.length) return config.monitor.timers.shutdown;
  let earliest = Number.POSITIVE_INFINITY;
  for (const [parameter, route] of Object.entries(config.monitor.routing)) {
    if (!route.primary && !(config.monitor.transfer === "on Any Alarm" && route.secondary)) continue;
    const votes = installed.map(id => {
      const monitor = snapshot.monitors[id];
      const result = monitor.parameters[parameter as keyof typeof monitor.parameters];
      const alarm = !monitor.enabled || result.executiveAlarm === true;
      const delay = parameter === "identStatus" && monitor.enabled
        ? result.value === "No Ident" ? config.monitor.timers.noIdent
          : result.value === "Continuous Ident" ? config.monitor.timers.continuousIdent : 0
        : 0;
      return { alarm, delay };
    });
    const qualified = config.monitor.votingLogic === "AND"
      ? votes.every(vote => vote.alarm) : votes.some(vote => vote.alarm);
    if (!qualified) continue;
    const delays = votes.filter(vote => vote.alarm).map(vote => vote.delay);
    earliest = Math.min(earliest, config.monitor.votingLogic === "AND" ? Math.max(...delays) : Math.min(...delays));
  }
  return earliest + config.monitor.timers.shutdown;
}

export function advanceDvorProtection(
  original: Dvor1150aConfig,
  previous: DvorProtectionState,
  seconds: number,
  mainTransmitter: DvorTransmitterId | null,
  excludedMonitors: readonly DvorMonitorId[] = [],
) {
  let config = original;
  let state = { ...previous };
  let snapshot = buildDvor1150aSnapshot(config, undefined, mainTransmitter ?? undefined, undefined, excludedMonitors);
  const events: string[] = [];
  const faults: { config: Dvor1150aConfig; snapshot: Dvor1150aSnapshot; elapsed: number }[] = [];
  const result = () => ({ config, state, snapshot, events, faults });
  if (!Number.isFinite(seconds) || seconds <= 0) return result();
  if (config.simulation.integralMonitorBypass) {
    state = { ...cancelDvorProtectionStart(state), alarmElapsed: 0, remaining: Math.max(0, state.remaining - seconds) };
    return result();
  }
  let budget = seconds;
  const available = (id: DvorTransmitterId) => transmitterAvailable(config, id);
  const route = (target: DvorTransmitterId | null) => {
    config = structuredClone(config);
    for (const id of DVOR_TRANSMITTER_IDS) {
      config.transmitters[id].onAir = id === target;
      config.transmitters[id].load = false;
    }
    snapshot = buildDvor1150aSnapshot(config, undefined, mainTransmitter ?? undefined, undefined, excludedMonitors);
    state.alarmElapsed = 0;
    state.automaticRoute = true;
    state = clearDvorMonitorShutdownAfterRf(state, snapshot);
  };
  const shutdown = () => {
    route(null);
    state.monitorShutdown = true;
    const restart = config.station.automaticRestartsEnabled && state.restartAttempts < 2;
    state.phase = restart ? "restart-wait" : "lockout";
    // TM 2-45 inhibits RF for at least 20 s; Table 3-3 fixes restart #2 at 5 min.
    state.remaining = restart ? state.restartAttempts === 0
      ? Math.max(20, config.station.firstRestartDelay ?? 50) : 300 : 20;
    state.target = restart ? restartTarget(config, mainTransmitter) ?? null : null;
    events.push("Automatic monitor shutdown");
  };
  // Consume elapsed time across boundaries, including background-throttled ticks.
  for (let transitions = 0; transitions < 32; transitions++) {
    if (state.phase === "lockout") { state.remaining = Math.max(0, state.remaining - budget); break; }
    if (state.phase === "cold-transfer" || state.phase === "restart-wait") {
      // This is a committed deadline. Current policy governs future shutdowns;
      // explicit operator cancellation is handled at the command boundary.
      if (budget + 1e-9 < state.remaining) {
        state.remaining -= budget;
        break;
      }
      budget = Math.max(0, budget - state.remaining);
      state.remaining = 0;
      if (state.phase === "cold-transfer") {
        const target = state.target;
        if (!target || !available(target)) { shutdown(); continue; }
        route(target);
        state.phase = "monitoring";
        state.target = null;
        events.push(`Automatic monitor transfer to ${target.toUpperCase()}`);
      } else {
        const target = state.target;
        state.target = null;
        if (!target || !available(target)) { state.phase = "lockout"; break; }
        state.restartAttempts++;
        route(target);
        state.phase = "monitoring";
        events.push(`Automatic restart ${state.restartAttempts} to ${target.toUpperCase()}`);
      }
      continue;
    }
    const active = snapshot.voting.activeTransmitter;
    if (!active || !snapshot.voting.transferRequested) { state.alarmElapsed = 0; break; }
    const required = Math.max(0, protectionDelay(config, snapshot, excludedMonitors) - state.alarmElapsed);
    if (budget + 1e-9 < required) { state.alarmElapsed += budget; break; }
    budget = Math.max(0, budget - required);
    faults.push({ config: structuredClone(config), snapshot: structuredClone(snapshot), elapsed: seconds - budget });
    const target = active === "tx1" ? "tx2" : "tx1";
    if (config.station.transmitterConfig === "Dual Transmitters"
      && active === (mainTransmitter ?? active) && available(target)) {
      if (config.station.standbyMode === "Hot Standby" && config.transmitters[target].load) {
        route(target);
        events.push(`Automatic monitor transfer to ${target.toUpperCase()}`);
      } else {
        route(null);
        state.phase = "cold-transfer";
        state.remaining = 20;
        state.target = target;
        events.push(`Cold standby transfer pending to ${target.toUpperCase()}`);
      }
    } else shutdown();
  }
  return result();
}
