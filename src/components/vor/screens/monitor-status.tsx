"use client";

import { useVorPmdtStore } from "@/stores/vor-pmdt-store";

function StatusMark({ active, color = "green" }: { active: boolean; color?: "green" | "yellow" | "red" }) {
  const letter = active ? (color === "green" ? "G" : color === "yellow" ? "Y" : "R") : "";
  return <span aria-hidden className={`pmdt-monitor-status-mark pmdt-monitor-status-mark--${active ? color : "empty"}`}>{letter}</span>;
}

export function MonitorStatus({ monitorNumber }: { monitorNumber: 1 | 2 }) {
  const data = useVorPmdtStore((state) => state.data);
  const derived = useVorPmdtStore((state) => state.derived);
  const id = monitorNumber === 1 ? "mon1" : "mon2";
  const monitor = derived.monitors[id];
  // Fig. 3-38 describes the selected CCA, never the other monitor's health.
  const { primaryAlarm, secondaryAlarm } = monitor;
  const flag = (name: string) => data.monitorAgenAlerts.some(row => row.label === name && row[id]);
  const preAlarm = flag("Pre-Alarm");
  const rfLoss = monitor.enabled && monitor.parameters.rfLevel.value === "LOW";

  return (
    <section className="pmdt-monitor-status" aria-label={`Monitor ${monitorNumber} status`}>
      <time className="pmdt-monitor-date">{data.timestamp}</time>
      <div className="pmdt-monitor-status-grid">
        <div className="pmdt-monitor-status-column">
          <fieldset>
            <legend>Alarm / Alerts</legend>
            <div className="pmdt-monitor-status-row"><StatusMark active={primaryAlarm} color="red" /><span>Primary Alarm</span></div>
            <div className="pmdt-monitor-status-row"><StatusMark active={secondaryAlarm} color="yellow" /><span>Secondary Alarm</span></div>
            <div className="pmdt-monitor-status-row"><StatusMark active={preAlarm} color="yellow" /><span>Pre-Alarm</span></div>
            <div className="pmdt-monitor-status-row"><StatusMark active={flag("Maintenance Alert")} color="yellow" /><span>Maintenance Alert</span></div>
          </fieldset>
          <fieldset>
            <legend>Status</legend>
            <div className="pmdt-monitor-status-row pmdt-monitor-status-row--split"><StatusMark active={!data.local} /><span>Remote Mode</span><StatusMark active={data.local} color="yellow" /><span>Local Mode</span></div>
            <div className="pmdt-monitor-status-row"><StatusMark active={Object.values(derived.effectiveTransmitters).some(tx => tx.load)} /><span>Hot Standby Present</span></div>
            <div className="pmdt-monitor-status-row pmdt-monitor-status-row--value"><span /> <span>CPU Shutdown</span><span>Normal</span></div>
          </fieldset>
        </div>
        <fieldset className="pmdt-monitor-maintenance">
          <legend>Maintenance Alerts</legend>
          {[
            "ROM Fault",
            "RAM Fault",
            "Functional Fault",
            "EEPROM Fault",
            "Monitor Synch Unlock",
            "IF DSP Boot Fault",
            "IF DSP Heartbeat Fault",
            "Commutator Sync Fault",
            "Antenna #1 Az Fault - RF Level",
            "Antenna #1 Az Fault - Mod %",
          ].map((label) => (
            <div key={label} className="pmdt-monitor-status-row pmdt-monitor-status-row--maintenance"><span>{label}</span><StatusMark active={rfLoss && label === "Antenna #1 Az Fault - RF Level"} color="yellow" /></div>
          ))}
        </fieldset>
      </div>
    </section>
  );
}
