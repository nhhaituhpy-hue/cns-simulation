import type { DmeCabinetLamp, DmeCabinetLedState } from "@/lib/dme1119a/cabinet-leds";
import { dmeLcuScreen } from "@/lib/dme1119a/lcu-display";
import type { DmePmdtData } from "@/lib/dme-types";

export const lcuTransmitterRows = [
  { key: "main", label: "MAIN SELECT", tone: "green" },
  { key: "antenna", label: "ANTENNA", tone: "green" },
  { key: "load", label: "LOAD", tone: "green" },
  { key: "off", label: "OFF", tone: "red" },
] as const;

export const lcuMonitorColumns = [
  { key: "normal", state: "normal", tone: "green" },
  { key: "primary", state: "primary-alarm", tone: "red" },
  { key: "secondary", state: "secondary-alarm", tone: "red" },
] as const;

const systemIndicators = [
  { key: "maintenanceAlert", label: "MAINTENANCE ALERT", tone: "red" },
  { key: "remoteControlFault", label: "REMOTE CONTROL FAULT", tone: "red" },
  { key: "batteryFault", label: "BATTERY FAULT", tone: "red" },
  { key: "onBattery", label: "ON BATTERY", tone: "amber" },
  { key: "interlockedOff", label: "INTERLOCKED OFF", tone: "red" },
  { key: "powerOn", label: "LCU POWER ON", tone: "green" },
] as const;

type TxRow = (typeof lcuTransmitterRows)[number];
type MonitorColumn = (typeof lcuMonitorColumns)[number];
type MonitorPath = "integral" | "standby";
type LcuLeds = DmeCabinetLedState["lcu"];

export interface DmeLcuLamp {
  id: string;
  color: DmeCabinetLamp;
}

export function dmeLcuView(data: DmePmdtData, leds: LcuLeds, page: number, monitors: LcuLeds["monitors"], lampTest: boolean) {
  const powered = leds.powerOn;
  const single = data.rmsConfigStation.transmitterConfig === "Single Transmitter";
  const hotStandby = !single && data.rmsConfigStation.hotStandby;
  const dualMonitor = data.rmsConfigStation.monitorConfig === "Dual Monitors";
  const standbyMonitor = hotStandby && dualMonitor;
  const lamp = (id: string, live: DmeCabinetLamp, test: DmeCabinetLamp, available = true): DmeLcuLamp => ({
    id: `lcu-${id}`,
    color: powered && available ? (lampTest ? test : live) : "off",
  });

  return {
    powered,
    single,
    hotStandby,
    standbyMonitor,
    screen: powered ? dmeLcuScreen(data, page) : null,
    txLamp: (tx: 1 | 2, row: TxRow) => lamp(`tx${tx}-${row.key}`, leds.transmitters[tx][row.key], row.tone, tx === 1 || !single),
    monitorLamp: (path: MonitorPath, monitor: 1 | 2, column: MonitorColumn) => lamp(
      `monitor-${path}-${monitor}-${column.key}`,
      monitors[path][monitor] === column.state ? column.tone : "off",
      column.tone,
      (path === "integral" || standbyMonitor) && (monitor === 1 || dualMonitor),
    ),
    bypassLamp: (path: MonitorPath) => lamp(`bypass-${path}`, leds.bypass[path] ? "amber" : "off", "amber", path === "integral" || standbyMonitor),
    localLamp: lamp("local-control", leds.localControl ? "green" : "off", "green"),
    system: systemIndicators.map(({ key, label, tone }) => ({
      label: key === "powerOn" ? "LCU POWER OK" : label,
      lamp: lamp(`system-${label.toLowerCase().replaceAll(" ", "-")}`, leds[key] ? tone : "off", tone),
    })),
  };
}
