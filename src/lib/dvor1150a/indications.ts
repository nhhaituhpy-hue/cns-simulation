import type { Dvor1150aConfig, Dvor1150aSnapshot } from "./config-types";

// TST stimuli are separate from the examiner's answer and are never stored in a site profile.
export const signals = ["audio1", "lvps1", "bcps2", "rf-sample", "distribution", "sb12", "carrier2"] as const;
export type DvorIncident = typeof signals[number];

export function isolateDvorFault(config: Dvor1150aConfig, snapshot: Dvor1150aSnapshot) {
  const fault = (subsystem: string, result: string) => ({ subsystem, result });
  const { tx1, tx2 } = config.transmitters;
  const signal = config.simulation.incident;
  if (signal === "lvps1") return fault("Power Supplies", "TX1 LVPS");
  if (signal === "bcps2") return fault("Power Supplies", "TX2 BCPS");
  if (signal === "audio1") return fault("Audio Generator", "Audio Generator 1");
  if (signal === "distribution") return fault("Distribution", "Notch Monitor");
  if (signal === "rf-sample") return fault("Monitor", "RF Monitor / VSWR");
  if (signal === "sb12") return fault("Power Amplifier", "TX1 SB1 / SB2");
  if (signal === "carrier2") return fault("Power Amplifier", "TX2 Carrier Power");
  if (config.simulation.csbTx1 === "failed") return fault("Power Amplifier", "TX1 Carrier Power");
  for (const [index, tx] of [tx1, tx2].entries()) {
    if (tx.faults.frequencyError) return fault("Synthesizer", `TX${index+1} Frequency`);
    if (tx.faults.overtemperature || tx.faults.carrierVswr) return fault("Power Amplifier", `TX${index+1} ${tx.faults.overtemperature ? "Temperature" : "VSWR"}`);
  }
  if (!snapshot.monitors.mon1.enabled) return fault("Monitor", "Monitor 1 unavailable");
  if (config.station.monitorConfig === "Dual Monitors" && !snapshot.monitors.mon2.enabled) return fault("Monitor", "Monitor 2 unavailable");
  // Do not infer a faulty assembly from an RF setpoint or an off-air measurement.
  if (snapshot.voting.activeTransmitter && snapshot.monitorAnnunciation.alarm) {
    return { subsystem: null, result: "Monitor alarm · fault not isolated" };
  }
  return { subsystem: null, result: "NO FAULT FOUND" };
}
