import { DVOR_MONITOR_IDS, DVOR_MONITOR_PARAMETERS, type Dvor1150aSnapshot } from "./config-types";
import { buildDvor1150aSnapshot, monitorParameterLabels } from "./engine";
import { appendDvorFault, initialDvorFaultHistory, sampleDvorFaultHistory } from "./fault-history";
import type { dvor1150aScenarioEntry } from "./scenario";
import type { VorPmdtData } from "../vor-types";

export type IncidentLogs = Pick<VorPmdtData, "alarmLogs" | "maintenanceLogs" | "rmsCommandLogs">;
export const emptyLogs = (): IncidentLogs => ({ alarmLogs: [], maintenanceLogs: [], rmsCommandLogs: [] });
export const rmsTime = (timestamp: string) => new Date(timestamp).toLocaleString("en-GB", {
  timeZone: "UTC", day: "2-digit", month: "2-digit", year: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
}).replace(",", "");

// TM 3.6.7.3.2–4: log transitions, not periodic copies of the current panel.
export function transitionLogs(logs: IncidentLogs, before: Dvor1150aSnapshot | undefined,
  after: Dvor1150aSnapshot, timestamp: string): IncidentLogs {
  const timeTag = rmsTime(timestamp);
  const alarms: IncidentLogs["alarmLogs"] = [];
  const alerts: IncidentLogs["maintenanceLogs"] = [];
  for (const id of DVOR_MONITOR_IDS) {
    const type = id === "mon1" ? "Monitor 1" : "Monitor 2";
    for (const key of DVOR_MONITOR_PARAMETERS) {
      const active = (s?: Dvor1150aSnapshot) => !!(s?.monitors[id].enabled && s.monitors[id].parameters[key].executiveAlarm);
      if (active(before) !== active(after)) alarms.push({ timeTag, type, alarm: monitorParameterLabels[key], state: active(after) ? "Alarm" : "Normal" });
    }
  }
  for (const row of after.data.generalAlerts) {
    if (!!before?.data.generalAlerts.find(x => x.id === row.id)?.checked !== row.checked) {
      alerts.push({ timeTag, type: "General", alert: row.label, state: row.checked ? "Alert" : "Normal" });
    }
  }
  for (const row of after.data.monitorAgenAlerts) {
    if (row.label === "Primary Alarm" || row.label === "Secondary Alarm") continue;
    const old = before?.data.monitorAgenAlerts.find(x => x.label === row.label);
    for (const id of ["mon1", "mon2", "agen1", "agen2"] as const) {
      if (!!old?.[id] !== row[id]) alerts.push({ timeTag, type: id.startsWith("mon") ? `Monitor ${id.at(-1)}` : `Audio Gen ${id.at(-1)}`,
        alert: row.label, state: row[id] ? "Alert" : "Normal" });
    }
  }
  return {
    alarmLogs: alarms.length ? [...alarms, ...logs.alarmLogs].slice(0, 100) : logs.alarmLogs,
    maintenanceLogs: alerts.length ? [...alerts, ...logs.maintenanceLogs].slice(0, 100) : logs.maintenanceLogs,
    rmsCommandLogs: logs.rmsCommandLogs,
  };
}

export function handoverEvidence(entry: ReturnType<typeof dvor1150aScenarioEntry>, start: string) {
  let history = initialDvorFaultHistory();
  let logs = emptyLogs();
  let previous: Dvor1150aSnapshot | undefined;
  for (const fault of entry.faults) {
    if (fault.config.simulation.csbTx1 === "failed" && !previous) {
      // Known TST pre-fault calibration, not measured field data. The 80%/−40°
      // offsets apply to the replacement card, not to the previous healthy one.
      const nominal = structuredClone(fault.config);
      nominal.simulation.csbTx1 = "installed";
      nominal.transmitters.tx1.offsets.outputPowerScale = 100;
      nominal.transmitters.tx1.offsets.carrierSidebandPhaseOffsetFine = 33;
      previous = buildDvor1150aSnapshot(nominal, undefined, "tx1");
      const priorAt = new Date(Date.parse(start) - fault.elapsed * 1000).toISOString();
      history = sampleDvorFaultHistory(history, nominal, previous, priorAt);
    }
    history = appendDvorFault(history, fault.config, fault.snapshot, start);
    logs = transitionLogs(logs, previous, fault.snapshot, start);
    previous = fault.snapshot;
  }
  return { logs: transitionLogs(logs, previous, entry.snapshot, start),
    history: sampleDvorFaultHistory(history, entry.config, entry.snapshot, start) };
}

/** Local, display-only history. Never used as the examiner's record of actions. */
export type StoredIncident = IncidentLogs & {
  events: import("./fault-history").DvorFaultEvent[];
  parameters: import("../simulator-config/parameter-change").SimulatorParameterChangeLogEntry[];
};

export function readIncident(value: StoredIncident | undefined): StoredIncident | null {
  if (!value || !Array.isArray(value.events) || value.events.length > 3) return null;
  const text = (s: unknown) => typeof s === "string" && s.length <= 512;
  const rows = (list: unknown, fields: string[]) => Array.isArray(list) && list.length <= 100
    && list.every(x => x && fields.every(k => text(x[k])));
  if (!rows(value.alarmLogs, ["timeTag", "type", "alarm", "state"])
    || !rows(value.maintenanceLogs, ["timeTag", "type", "alert", "state"])
    || !rows(value.rmsCommandLogs, ["timeTag", "userName", "command"])
    || !rows(value.parameters, ["timeTag", "userName", "file", "parameter", "state"])) return null;
  const sample = (s: import("./fault-history").DvorFaultSample | null) => !!s && text(s.timestamp) && Number.isFinite(Date.parse(s.timestamp))
    && rows(s.rows, ["label", "mon1Value", "mon2Value", "mon1Status", "mon2Status", "unit"])
    && DVOR_MONITOR_IDS.every(id => s.sidebandFaults?.[id] === null || (Array.isArray(s.sidebandFaults?.[id])
      && s.sidebandFaults[id].length <= 48 && s.sidebandFaults[id].every(Number.isInteger)));
  if (value.events.some(e => !e?.lcu?.enabled || !e.lcu.on || !text(e.lcu.logic) || !sample(e.alarm)
    || !DVOR_MONITOR_IDS.every(id => e.prior?.[id] === null || sample(e.prior?.[id])))) return null;
  return structuredClone(value);
}
