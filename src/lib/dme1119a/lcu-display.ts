import type { DmePmdtData } from "@/lib/dme-types";
import { deriveDmeCabinetLedState, dmeMonitorReading, type DmeCabinetLedState } from "./cabinet-leds";

type Monitors = DmeCabinetLedState["lcu"]["monitors"];
export type DmeLcuMonitors = Monitors & { activeAlarmKeys?: string[] };
const paths = ["integral", "standby"] as const;
const monitors = [1, 2] as const;
const fields = [["Delay", "Delay"], ["Spacing", "Spacing"], ["TX Power", "Tx Power"], ["ERP", "ERP"], ["Eff", "Efficiency"], ["PRF", "PRF"]] as const;

/** Manual §3.9.1: monitor number selects a measurement column, not a transmitter. */
export function dmeLcuScreen(data: DmePmdtData, page: number) {
  const dualMon = data.rmsConfigStation.monitorConfig === "Dual Monitors";
  const pages = paths.flatMap(path => path === "standby" && data.rmsConfigStation.transmitterConfig === "Single Transmitter" ? [] :
    monitors.filter(m => dualMon || m === 1).map(m => ({ path, m })));
  const count = pages.length + 1;
  const index = ((Math.trunc(Number.isFinite(page) ? page : 0) % count) + count) % count;
  const selected = pages[index];
  if (!selected) return { title: "Triggers", count, rows: monitors.filter(m => dualMon || m === 1).map(m =>
    [`Monitor ${m}`, data.monitorTrigger[m === 1 ? "monitor1" : "monitor2"]] as const) };
  const {path, m} = selected;
  const source = path === "integral" ? data.integralData : data.standbyData;
  const column = m === 1 ? "mon1Value" : "mon2Value";
  return { title: `${path === "integral" ? "Integral" : "Standby"} Monitor ${m}`, count,
    rows: fields.filter(([label]) => path === "integral" || label !== "ERP").map(([label, field]) =>
      [label, source.find(row => row.label === field)?.[column] ?? "—"] as const) };
}

/** Panel indication only: never switches a relay or delays PMDT/protection. */
export function sampleDmeLcuMonitors(data: DmePmdtData, at: number, started: Map<string, number>): DmeLcuMonitors {
  const seen = new Set<string>();
  const activeAlarmKeys: string[] = [];
  const states: DmeLcuMonitors = { integral: {1:"off", 2:"off"}, standby: {1:"off", 2:"off"}, activeAlarmKeys };
  for (const path of paths) for (const mon of monitors) {
    const reading = dmeMonitorReading(data, path, mon);
    if (reading.state === "off") continue;
    states[path][mon] = reading.warning ? "pre-alarm" : "normal";
    const delay = path === "integral" ? data.monitorTimers.integralShutdownDelay : data.monitorTimers.standbyShutdownDelay;
    for (const {label, level} of reading.alarms) {
      const key = `${path}:${mon}:${label}:${level}`;
      seen.add(key);
      const since = Math.min(started.get(key) ?? at, at);
      started.set(key, since);
      if (at - since < delay * 1000) continue;
      activeAlarmKeys.push(key);
      if (states[path][mon] !== "primary-alarm") states[path][mon] = level;
    }
  }
  for (const key of started.keys()) if (!seen.has(key)) started.delete(key);
  return states;
}

export function dmeLcuAlarmKeys(data: DmePmdtData, monitors?: DmeLcuMonitors): string[] {
  if (!data.connected) return [];
  const lcu = deriveDmeCabinetLedState(data).lcu;
  const readings = monitors ?? lcu.monitors;
  const qualified = monitors?.activeAlarmKeys ?? paths.flatMap(p => ([1, 2] as const).flatMap(m =>
    readings[p][m].endsWith("-alarm") && readings[p][m] !== "pre-alarm" ? [`${p}:${m}:${readings[p][m]}`] : []));
  const audible = qualified.filter(key => !data.monitors[key.startsWith("standby:") ? "standby" : "integral"].bypass);
  // RMS maintenance includes raw row alarms. Using that aggregate as an
  // audible event would sound before qualification and repeat the same fault.
  const maintenance = [
    ...(data.rmsStatus.acFailure ? ["maintenance:ac"] : []),
    ...(["tx1", "tx2"] as const).filter(tx => data.txStatus.maintenanceAlert[tx]).map(tx => `maintenance:${tx}`),
    ...data.rmsTemperatureData.filter(row => typeof row.high === "number" && row.value >= row.high).map(row => `maintenance:temperature:${row.parameter}`),
  ];
  return [...audible, ...maintenance, ...(["remoteControlFault", "batteryFault", "interlockedOff"] as const).filter(key => lcu[key]),
    ...(data.monitorTransmitterStatus.monitorAlarmShutdown ? ["monitorShutdown"] : [])];
}
