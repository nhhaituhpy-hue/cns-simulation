import { cloneDefaultVorPmdtData } from "@/lib/vor-pmdt-defaults";
import { dvorSidebandFactors } from "./sideband";
import { indicatedCarrier, indicatedCarrierVswr } from "./hardware-calibration";
import { readDvorAcMonitor } from "./ac-monitor";
import type {
  VorAlarmLimitRow,
  VorIndicatorColor,
  VorIntegralDataRow,
  VorMonitorOffsetRow,
  VorParameterStatus,
  VorPmdtData,
  VorTxConfigNominal,
  VorTxDualValueRow,
  VorTxFrequencyRow,
  VorTxVswrRow,
} from "@/lib/vor-types";
import {
  DVOR_MONITOR_IDS,
  DVOR_MONITOR_PARAMETERS,
  DVOR_TRANSMITTER_IDS,
  dvorAlarmToIndicator,
  type Dvor1150aConfig,
  type Dvor1150aSnapshot,
  type DvorAlarmBand,
  type DvorAlarmState,
  type DvorConfigValidationIssue,
  type DvorEffectiveTransmitter,
  type DvorGroundCheckResult,
  type DvorIntegrityTestResult,
  type DvorMonitorId,
  type DvorMonitorParameter,
  type DvorMonitorParameterResult,
  type DvorMonitorResult,
  type DvorTransmitterId,
} from "./config-types";
import { createDefaultDvor1150aConfig, testGeneratorDvor1150aCalibration, defaultDvorTestGenerator } from "./defaults";
import { projectDvorKeyer } from "./keyer";

export const monitorParameterLabels: Record<DvorMonitorParameter, string> = {
  azimuth: "Azimuth",
  hz30Modulation: "30 Hz Modulation",
  hz9960Modulation: "9960 Hz Modulation",
  deviation: "9960 Hz Deviation",
  rfLevel: "RF Level",
  identModulation: "Ident Modulation",
  identStatus: "Ident Status",
  identCode: "Ident Code",
  txPower: "Tx Power",
  txFrequencyError: "Tx Frequency Error",
  notchMonitor: "Notch Monitor",
  sidebandVswr: "Sideband VSWR",
};

const monitorParameterUnits: Record<DvorMonitorParameter, string> = {
  azimuth: "°",
  hz30Modulation: "%",
  hz9960Modulation: "%",
  deviation: "Ratio",
  rfLevel: "dB",
  identModulation: "%",
  identStatus: "",
  identCode: "",
  txPower: "Watts",
  txFrequencyError: "ppm",
  notchMonitor: "dB",
  sidebandVswr: ":1",
};

const numericLimitParameters = [
  "hz30Modulation",
  "hz9960Modulation",
  "deviation",
  "rfLevel",
  "identModulation",
  "txPower",
  "txFrequencyError",
] as const;

type NumericLimitParameter = (typeof numericLimitParameters)[number];

const alarmLimitParameters: readonly NumericLimitParameter[] = [
  "hz30Modulation",
  "hz9960Modulation",
  "deviation",
  "rfLevel",
  "txPower",
  "txFrequencyError",
  "identModulation",
];

// The reference PMDT's antenna VSWR profile is a 48-antenna measurement. The
// transmitter VSWR values are the source-side four-sideband measurements, so
// a change in transmitter VSWR is reflected across the antenna profile by the
// change from the reference transmitter average. Keeping the reference value
// explicit preserves the screenshot defaults while still making the screens
// respond to transmitter configuration changes.
const referenceTransmitterSidebandVswr = (1.11 + 1.17 + 1.08 + 1.11) / 4;
export const groundCheckAzimuths = [0, 22.5, 45, 67.5, 90, 112.5, 135, 157.5, 180, 202.5, 225, 247.5, 270, 292.5, 315, 337.5];

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

function formatValue(value: number, digits: number): string {
  return value.toFixed(digits);
}

function formatMonitorValue(parameter: DvorMonitorParameter, value: number | string): string {
  if (typeof value === "string") return value;
  if (parameter === "azimuth") return formatValue(value, 2);
  if (parameter === "deviation") return formatValue(value, 2);
  if (parameter === "txPower") return formatValue(value, 1);
  if (parameter === "txFrequencyError") return formatValue(value, 0);
  return formatValue(value, 1);
}

function statusForValue(value: number, limits: DvorAlarmBand): DvorAlarmState {
  if (value <= limits.alarmLow || value >= limits.alarmHigh) return "alarm";
  if (value <= limits.preAlarmLow || value >= limits.preAlarmHigh) return "warning";
  return "normal";
}

function statusForAzimuth(value: number, nominal: number, limits: Dvor1150aConfig["monitor"]["azimuthLimits"]): DvorAlarmState {
  const delta = Math.abs(value - nominal);
  if (delta >= limits.alarm) return "alarm";
  if (delta >= limits.preAlarm) return "warning";
  return "normal";
}

function statusForText(parameter: "identStatus" | "identCode", value: string): DvorAlarmState {
  if (parameter === "identStatus") return value === "Normal" ? "normal" : "alarm";
  return value.trim().length >= 2 ? "normal" : "alarm";
}

function statusForVswr(values: number[], config: Dvor1150aConfig["monitor"]["sidebandVswr"]): DvorAlarmState {
  const alarmCount = values.filter((value) => value >= config.alarm).length;
  if (alarmCount >= config.numberAntennasInAlarm) return "alarm";
  if (values.some((value) => value >= config.preAlarm)) return "warning";
  return "normal";
}

function statusForNotchMonitor(
  config: Dvor1150aConfig,
  monitorId: DvorMonitorId,
  baselineRows: VorPmdtData["notchData"],
): DvorAlarmState {
  const rawScale = config.monitor.rawMeasurements[monitorId].notchMonitor / 100;
  const calibrationScale = config.monitor.calibration[monitorId].notchScale / 100;
  const maximumDeviation = baselineRows.reduce((maximum, row) => {
    const baseline = Math.max(Math.abs(row.baseline), 1);
    const current = row[monitorId] * rawScale * calibrationScale;
    return Math.max(maximum, Math.abs(current - row.baseline) / baseline * 100);
  }, 0);
  return maximumDeviation >= config.monitor.notchTolerance ? "alarm" : "normal";
}

function isInstalledMonitor(config: Dvor1150aConfig, monitorId: DvorMonitorId): boolean {
  return config.station.monitorConfig !== "Single Monitor" || monitorId === "mon1";
}

function effectiveIdentCode(config: Dvor1150aConfig, transmitterId: DvorTransmitterId): string {
  const nominal = config.transmitters[transmitterId].nominal;
  // The standby transmitter must keep the station identification after a
  // transfer. "Different Ident" remains an explicit training override; the
  // normal "Same as Main Ident" route takes TX1's station-ident source.
  if (transmitterId === "tx2" && nominal.standbyIdentCode === "Same as Main Ident") {
    return config.transmitters.tx1.nominal.mainIdentCode;
  }
  return nominal.mainIdentCode;
}

// Fixed calibration references, not the user's mutable draft/profile. Each
// transmitter keeps its original baseline when its power controls are unchanged.
const referenceCarrierSettings = {
  tx1: { nominalPower: 70, outputPowerScale: 84 },
  tx2: { nominalPower: 70, outputPowerScale: 93.5 },
} as const;

function effectiveTransmitter(
  config: Dvor1150aConfig,
  transmitterId: DvorTransmitterId,
): DvorEffectiveTransmitter {
  // Confirmed training model: both Nominal power and this TX's power scale
  // drive carrier and sideband power together, relative to its calibration.
  const reference = referenceCarrierSettings[transmitterId];
  const tx = config.transmitters[transmitterId];
  const nominal = tx.nominal;
  const offsets = tx.offsets;
  // A single-transmitter station keeps TX2's stored settings for a later
  // return to dual operation, but TX2 must not contribute an on-air/load
  // route or any live measurement while that station mode is active.
  const enabled = tx.enabled
    && !tx.faults.disabled
    && !(config.station.transmitterConfig === "Single Transmitter" && transmitterId === "tx2");
  const onAir = tx.onAir && enabled;
  const load = tx.load && !onAir && enabled;
  // TST: 100 W calibrated carrier. A failed CSB stage leaves the SB paths powered.
  const csb = transmitterId === "tx1" ? config.simulation.csbTx1 : undefined;
  // Both TX in this TST exercise share a calibrated 100 W reference. Do not
  // feed the unrelated 70 W factory preset into the standby path on transfer.
  const calibratedPractice = csb !== undefined || (config.simulation.csbTx1 !== undefined && config.station.standbyMode === "Hot Standby");
  const effectiveOutputPower = enabled && csb !== "failed" ? nominal.outputPower * offsets.outputPowerScale / 100 : 0;
  const effectiveVoiceModulation = enabled ? nominal.voiceModulation * offsets.voiceModulationScale / 100 : 0;
  const effectiveIdentModulation = enabled ? nominal.identModulation * offsets.identModulationScale / 100 : 0;
  const effectiveReferenceModulation = enabled ? nominal.referenceModulation * offsets.referenceModulationScale / 100 : 0;
  const effectiveSboRfLevel = enabled
    ? nominal.sboRfLevel
      * (calibratedPractice ? 1 : nominal.outputPower / reference.nominalPower)
      * (calibratedPractice ? 1 : offsets.outputPowerScale / reference.outputPowerScale)
      * offsets.txSidebandRfLevelScale / 100
    : 0;
  const sidebandScale = [
    offsets.sideband1RfLevelScale,
    offsets.sideband2RfLevelScale,
    offsets.sideband3RfLevelScale,
    offsets.sideband4RfLevelScale,
  ];
  const sidebandPower = onAir || load
    ? sidebandScale.map((scale, index) => {
        // The individual sideband RF level settings are voltage scale
        // factors: 70.7% therefore produces approximately 50% power.
        const voltageScale = scale / 100;
        return effectiveSboRfLevel
          * voltageScale ** 2
          / 41 * dvorSidebandFactors(config.sidebandTrims, transmitterId, index).power;
      })
    : [0, 0, 0, 0];
  const carrierFrequencyMHz = config.station.frequencyMHz * (1 + tx.frequencyErrorPpm / 1_000_000);
  const txHasFault = csb === "failed" || tx.faults.carrierVswr || tx.faults.overtemperature || tx.faults.frequencyError;
  const status: VorIndicatorColor = !enabled || txHasFault ? "red" : onAir || load ? "green" : "gray";
  const sidebandVswrOffsets = [
    offsets.sideband1VswrOffset,
    offsets.sideband2VswrOffset,
    offsets.sideband3VswrOffset,
    offsets.sideband4VswrOffset,
  ];

  return {
    id: transmitterId,
    enabled,
    onAir,
    load,
    effectiveAzimuthIndex: nominal.azimuthIndex + offsets.azimuthAngleOffset,
    effectiveOutputPower,
    ...(calibratedPractice ? { carrierWatts: effectiveOutputPower } : {}),
    effectiveVoiceModulation,
    effectiveIdentModulation,
    effectiveReferenceModulation,
    effectiveSboRfLevel,
    identCode: effectiveIdentCode(config, transmitterId),
    carrierFrequencyMHz,
    sidebandPower,
    indicatedSidebandPower: sidebandPower.map((power, index) => power * dvorSidebandFactors(config.sidebandTrims, transmitterId, index).indication),
    // Figure 2-11 terminates Load RF in 50 ohms. Use an ideal match until
    // a load-mismatch model is supplied; retain explicit injected TX faults.
    carrierVswr: tx.faults.carrierVswr ? 3 : load ? 1 : Math.max(1, tx.vswr.carrier),
    sidebandVswr: tx.faults.carrierVswr
      ? tx.vswr.sidebands.map((value) => Math.max(value, 3))
      : tx.vswr.sidebands.map((value, index) => load ? 1 : Math.max(1, value + sidebandVswrOffsets[index])),
    status,
  };
}

function chooseActiveTransmitter(
  transmitters: Record<DvorTransmitterId, DvorEffectiveTransmitter>,
): DvorTransmitterId | null {
  return DVOR_TRANSMITTER_IDS.find((id) => transmitters[id].onAir) ?? null;
}

const referenceSidebandSettings: Record<DvorTransmitterId, { sboRfLevel: number; phaseCoarse: number; phaseFine: number }> = {
  tx1: { sboRfLevel: 62.075, phaseCoarse: 180, phaseFine: 33 },
  tx2: { sboRfLevel: 61.75, phaseCoarse: 90, phaseFine: -16 },
};

// Training-model calibration: preserve the reference snapshot at the default
// 0% voice modulation while matching the established DVOR 1150 response.
const voiceToDeviationFactor = 0.12;

function wrapPhaseDegrees(value: number): number {
  return ((value + 180) % 360 + 360) % 360 - 180;
}

/**
 * Training approximation calibrated to the operator's observation: losing one
 * of four RF branches takes a 30% reading to roughly 20-25%. Equal coherent
 * amplitude contributions give 22.5%; losing all four gives zero. This is not
 * a reproduction of the equipment DSP or its spatial commutation waveform.
 * Individual RF controls are voltage scales, so use sqrt(power / reference).
 */
function sidebandModulationValue(
  config: Dvor1150aConfig,
  transmitter: DvorEffectiveTransmitter,
  baselineModulation: number,
): number {
  const offsets = config.transmitters[transmitter.id].offsets;
  const reference = referenceSidebandSettings[transmitter.id];
  const phaseError = wrapPhaseDegrees(
    offsets.carrierSidebandPhaseOffsetCoarse
      - reference.phaseCoarse
      + offsets.carrierSidebandPhaseOffsetFine
      - reference.phaseFine,
  );
  const phaseEfficiency = Math.cos((phaseError * Math.PI) / 180);
  const referenceBranchPower = reference.sboRfLevel / 41;
  const amplitudeRatio = transmitter.sidebandPower.reduce(
    (sum, power) => sum + Math.sqrt(Math.max(0, power) / referenceBranchPower),
    0,
  ) / 4;
  const phaseAdjustment = (phaseEfficiency - 1) * 2;
  // Scale the whole recovered signal, rather than subtracting a small delta:
  // raw/reference modulation must not survive a complete sideband loss.
  return Math.max(0, baselineModulation + phaseAdjustment) * amplitudeRatio;
}

export function buildDvorMonitorCalibrationInput(
  config: Dvor1150aConfig,
  monitorId: DvorMonitorId,
  transmitter: DvorEffectiveTransmitter | null,
): Record<DvorMonitorParameter, number | string | number[]> {
  const raw = config.monitor.rawMeasurements[monitorId];
  const antenna = config.monitor.antennas[monitorId];
  const txAzimuthDelta = transmitter ? transmitter.effectiveAzimuthIndex - 5 : 0;
  const referenceDelta = transmitter ? transmitter.effectiveReferenceModulation - 27.72 : 0;
  const identDelta = transmitter ? transmitter.effectiveIdentModulation - 8 : 0;
  const sboDelta = transmitter ? transmitter.effectiveSboRfLevel - 62.075 : 0;
  const voiceDeviationDelta = transmitter
    ? transmitter.effectiveVoiceModulation * voiceToDeviationFactor
    : 0;
  const effectiveDefaultOutputPower = 70 * 84 / 100;
  const monitorReferencePower = 70.8 / 0.99;
  const inputAttenuationDelta = 14 - antenna.inputAttenuation;
  const primaryAzimuth = raw.azimuth + txAzimuthDelta;
  const carrierReference = transmitter ? referenceCarrierSettings[transmitter.id] : null;
  const carrierPowerRatio = transmitter?.carrierWatts !== undefined ? transmitter.carrierWatts / 100
    : transmitter && carrierReference
    ? transmitter.effectiveOutputPower
      / (carrierReference.nominalPower * carrierReference.outputPowerScale / 100)
    : 0;
  // RF Level is field strength expressed in dB: use the carrier power ratio,
  // not a linear SBO delta (which would double-count coupled power changes).
  // A finite -60 dB relative floor models no signal without log10(0)/Infinity.
  const carrierRfDeltaDb = 10 * Math.log10(Math.max(carrierPowerRatio, 1e-6));
  const calibratedRfBaseline = transmitter
    ? (referenceSidebandSettings[transmitter.id].sboRfLevel - 62.075) * 0.02
    : 0;
  const rfSourceLevel = raw.rfLevel + calibratedRfBaseline + carrierRfDeltaDb;
  const primaryRfLevel = rfSourceLevel + inputAttenuationDelta;
  // The manual allows a second field-monitor antenna with its own radial and
  // input attenuation.  The simulator represents the two receiver paths as
  // an equal-weight measurement; the default (antenna 2 disabled) remains
  // exactly the supplied reference trace.
  const secondAntennaEnabled = antenna.secondAntennaEnabled;
  const secondAzimuth = primaryAzimuth + (antenna.secondAzimuthAngle - antenna.azimuthAngle);
  const secondRfLevel = rfSourceLevel + (14 - antenna.secondInputAttenuation);
  const measuredAzimuth = secondAntennaEnabled
    ? (primaryAzimuth + secondAzimuth) / 2
    : primaryAzimuth;
  const measuredRfLevel = secondAntennaEnabled
    ? (primaryRfLevel + secondRfLevel) / 2
    : primaryRfLevel;
  const sidebandVswrDelta = transmitter
    ? transmitter.sidebandVswr.reduce((total, value) => total + value, 0) / transmitter.sidebandVswr.length - referenceTransmitterSidebandVswr
    : 0;

  return {
    azimuth: measuredAzimuth,
    hz30Modulation: raw.hz30Modulation + referenceDelta,
    hz9960Modulation: transmitter
      ? sidebandModulationValue(config, transmitter, raw.hz9960Modulation + referenceDelta)
      : 0,
    deviation: raw.deviation + sboDelta * 0.01 + voiceDeviationDelta,
    rfLevel: measuredRfLevel,
    identModulation: raw.identModulation + identDelta * 0.9,
    identStatus: transmitter?.id && config.transmitters[transmitter.id].faults.frequencyError ? "No Ident" : raw.identStatus,
    identCode: transmitter?.identCode ?? raw.identCode,
    txPower: transmitter?.carrierWatts !== undefined ? transmitter.carrierWatts
      : transmitter ? monitorReferencePower * transmitter.effectiveOutputPower / effectiveDefaultOutputPower
      : 0,
    txFrequencyError: transmitter?.id ? config.transmitters[transmitter.id].frequencyErrorPpm : raw.txFrequencyError,
    notchMonitor: raw.notchMonitor,
    // Figure 3-44 supplies dB units but no PMDT calibration sign/transfer.
    // Keep odd/even return-loss settings stored, not an invented ratio or RF
    // correction. Native UI explicitly marks this unsupported effect.
    sidebandVswr: raw.sidebandVswr.map(value => clamp(value + sidebandVswrDelta, 1, 10)),
  };
}

function calibratedMeasurement(
  config: Dvor1150aConfig,
  monitorId: DvorMonitorId,
  source: Record<DvorMonitorParameter, number | string | number[]>,
): Record<DvorMonitorParameter, number | string | number[]> {
  const calibration = config.monitor.calibration[monitorId];
  return {
    azimuth: Number(source.azimuth) + calibration.azimuthOffset,
    hz30Modulation: Number(source.hz30Modulation) * calibration.hz30ModulationScale / 100,
    hz9960Modulation: Number(source.hz9960Modulation) * calibration.hz9960ModulationScale / 100,
    deviation: Number(source.deviation) * calibration.deviationScale / 100,
    rfLevel: Number(source.rfLevel) + calibration.rfLevelOffset,
    identModulation: Number(source.identModulation) * calibration.identModulationScale / 100,
    identStatus: source.identStatus,
    identCode: source.identCode,
    // Tx Power Offset is labelled %, not W (Figure 3-44). Its percentage
    // basis is not documented here, so it is stored-only until validated.
    txPower: Number(source.txPower) * calibration.txPowerScale / 100,
    txFrequencyError: Number(source.txFrequencyError) + calibration.txFrequencyErrorOffset,
    notchMonitor: Number(source.notchMonitor) * calibration.notchScale / 100,
    sidebandVswr: [...(source.sidebandVswr as number[])],
  };
}

function monitorResult(
  config: Dvor1150aConfig,
  monitorId: DvorMonitorId,
  transmitter: DvorEffectiveTransmitter | null,
  notchBaselineRows: VorPmdtData["notchData"],
): DvorMonitorResult {
  const antenna = config.monitor.antennas[monitorId];
  const enabled = antenna.enabled && isInstalledMonitor(config, monitorId);
  const calibrated = calibratedMeasurement(config, monitorId, buildDvorMonitorCalibrationInput(config, monitorId, transmitter));
  const nominalAzimuth = antenna.secondAntennaEnabled
    ? (antenna.azimuthAngle + antenna.secondAzimuthAngle) / 2
    : antenna.azimuthAngle;
  const statuses: Record<DvorMonitorParameter, DvorMonitorParameterResult> = {
    azimuth: {
      value: Number(calibrated.azimuth),
      unit: monitorParameterUnits.azimuth,
      status: statusForAzimuth(Number(calibrated.azimuth), nominalAzimuth, config.monitor.azimuthLimits),
      indicator: "green",
    },
    hz30Modulation: { value: Number(calibrated.hz30Modulation), unit: monitorParameterUnits.hz30Modulation, status: "normal", indicator: "green" },
    hz9960Modulation: { value: Number(calibrated.hz9960Modulation), unit: monitorParameterUnits.hz9960Modulation, status: "normal", indicator: "green" },
    deviation: { value: Number(calibrated.deviation), unit: monitorParameterUnits.deviation, status: "normal", indicator: "green" },
    rfLevel: { value: Number(calibrated.rfLevel), unit: monitorParameterUnits.rfLevel, status: "normal", indicator: "green" },
    identModulation: { value: Number(calibrated.identModulation), unit: monitorParameterUnits.identModulation, status: "normal", indicator: "green" },
    identStatus: { value: String(calibrated.identStatus), unit: monitorParameterUnits.identStatus, status: "normal", indicator: "green" },
    identCode: { value: String(calibrated.identCode), unit: monitorParameterUnits.identCode, status: "normal", indicator: "green" },
    txPower: { value: Number(calibrated.txPower), unit: monitorParameterUnits.txPower, status: "normal", indicator: "green" },
    txFrequencyError: { value: Number(calibrated.txFrequencyError), unit: monitorParameterUnits.txFrequencyError, status: "normal", indicator: "green" },
    notchMonitor: { value: Number(calibrated.notchMonitor), unit: monitorParameterUnits.notchMonitor, status: "normal", indicator: "green" },
    sidebandVswr: { value: Number((calibrated.sidebandVswr as number[]).reduce((max, value) => Math.max(max, value), 0)), unit: monitorParameterUnits.sidebandVswr, status: "normal", indicator: "green" },
  };

  for (const parameter of numericLimitParameters) {
    const limits = config.monitor.alarmLimits[parameter];
    const state = statusForValue(Number(calibrated[parameter]), limits);
    statuses[parameter] = {
      ...statuses[parameter],
      status: state,
      indicator: dvorAlarmToIndicator(state),
    };
  }

  const azimuthState = statuses.azimuth.status;
  statuses.azimuth.indicator = dvorAlarmToIndicator(azimuthState);
  const identStatusState = statusForText("identStatus", String(calibrated.identStatus));
  statuses.identStatus = {
    ...statuses.identStatus,
    status: identStatusState,
    indicator: dvorAlarmToIndicator(identStatusState),
  };
  const identCodeState = statusForText("identCode", String(calibrated.identCode));
  statuses.identCode = {
    ...statuses.identCode,
    status: identCodeState,
    indicator: dvorAlarmToIndicator(identCodeState),
  };
  const notchAlarmState = transmitter && transmitter.carrierWatts !== 0 ? statusForNotchMonitor(config, monitorId, notchBaselineRows) : "normal";
  const notchRoute = config.monitor.routing.notchMonitor;
  const notchState: DvorAlarmState = notchAlarmState === "alarm"
    ? notchRoute.primary
      ? "alarm"
      : notchRoute.secondary
        ? "warning"
        : "normal"
    : "normal";
  statuses.notchMonitor = {
    ...statuses.notchMonitor,
    status: notchState,
    indicator: dvorAlarmToIndicator(notchState),
  };
  const sidebandValues = transmitter ? calibrated.sidebandVswr as number[] : [];
  const sidebandState = statusForVswr(sidebandValues, config.monitor.sidebandVswr);
  statuses.sidebandVswr = {
    ...statuses.sidebandVswr,
    status: sidebandState,
    indicator: dvorAlarmToIndicator(sidebandState),
  };

  // SELEX 571150A-0002 Rev E, 2-56, 2-58: the frequency divider and SB
  // couplers remain independent of the demodulated field. Zero CSB is not
  // a relay change. LOW and — are training readouts, not firmware literals.
  if (transmitter?.carrierWatts === 0) {
    for (const key of ["azimuth", "hz30Modulation", "hz9960Modulation", "deviation", "identModulation", "identCode", "notchMonitor"] as const) {
      statuses[key] = { ...statuses[key], value: "—", status: "normal", indicator: "gray" };
    }
    statuses.rfLevel = { ...statuses.rfLevel, value: "LOW", status: "alarm", indicator: "red" };
    statuses.identStatus = { ...statuses.identStatus, value: "No Ident", status: "alarm", indicator: "red" };
  }
  if (!transmitter) {
    // No on-air source: do not present stored field profiles as measurements.
    for (const parameter of DVOR_MONITOR_PARAMETERS) {
      if (parameter === "rfLevel" || parameter === "txPower" || parameter === "identStatus") continue;
      statuses[parameter] = { ...statuses[parameter], value: "—", status: "normal", indicator: "gray" };
    }
    for (const [parameter, value] of [["rfLevel", -60], ["txPower", 0]] as const) {
      const state = statusForValue(value, config.monitor.alarmLimits[parameter]);
      statuses[parameter] = { ...statuses[parameter], value, status: state, indicator: dvorAlarmToIndicator(state) };
    }
    statuses.identStatus = { ...statuses.identStatus, value: "No Ident", status: "alarm", indicator: "red" };
  }

  // Figure 3-34 Primary/Secondary classifies alarm severity, not MON1/MON2.
  // A stored legacy both=true keeps Primary precedence; neither disables the
  // optional executive route while preserving the measured number.
  const primaryAlarm = enabled && DVOR_MONITOR_PARAMETERS.some(parameter =>
    config.monitor.routing[parameter].primary && statuses[parameter].status === "alarm");
  const secondaryAlarm = enabled && DVOR_MONITOR_PARAMETERS.some(parameter =>
    !config.monitor.routing[parameter].primary && config.monitor.routing[parameter].secondary
    && (statuses[parameter].status === "alarm" || (parameter === "notchMonitor" && notchAlarmState === "alarm")));
  for (const parameter of DVOR_MONITOR_PARAMETERS) {
    const route = config.monitor.routing[parameter];
    const executiveAlarm = parameter === "notchMonitor" ? notchAlarmState === "alarm" : statuses[parameter].status === "alarm";
    statuses[parameter] = { ...statuses[parameter], executiveAlarm };
    if (!route.primary && route.secondary && statuses[parameter].status === "alarm") {
      statuses[parameter] = { ...statuses[parameter], status: "warning", indicator: "yellow" };
    }
  }
  const healthy = enabled && !primaryAlarm;

  return { id: monitorId, enabled, healthy, primaryAlarm, secondaryAlarm, parameters: statuses, sidebandVswr: sidebandValues };
}

function toParameterStatus(indicator: VorIndicatorColor): VorParameterStatus {
  if (indicator === "red") return "alarm";
  if (indicator === "yellow") return "warning";
  return "normal";
}

function buildIntegralData(
  monitors: Record<DvorMonitorId, DvorMonitorResult>,
  activeTransmitter: DvorEffectiveTransmitter | null,
): VorIntegralDataRow[] {
  const rows = [
    "azimuth",
    "hz30Modulation",
    "hz9960Modulation",
    "deviation",
    "rfLevel",
    "identModulation",
    "identStatus",
    "identCode",
    "txPower",
    "txFrequencyError",
  ].map((parameter) => {
    const key = parameter as Exclude<DvorMonitorParameter, "notchMonitor" | "sidebandVswr">;
    const mon1 = monitors.mon1.parameters[key];
    const mon2 = monitors.mon2.parameters[key];
    return {
      label: monitorParameterLabels[key],
      mon1Value: typeof mon1.value === "string" ? mon1.value : formatMonitorValue(key, mon1.value),
      mon1Status: mon1.indicator,
      mon2Value: typeof mon2.value === "string" ? mon2.value : formatMonitorValue(key, mon2.value),
      mon2Status: mon2.indicator,
      unit: mon1.unit,
    };
  });
  const txFrequencyRow: VorIntegralDataRow = {
    label: "Tx Frequency",
    mon1Value: activeTransmitter ? formatValue(activeTransmitter.carrierFrequencyMHz, 4) : "—",
    mon1Status: activeTransmitter ? "green" : "gray",
    mon2Value: activeTransmitter ? formatValue(activeTransmitter.carrierFrequencyMHz, 4) : "—",
    mon2Status: activeTransmitter ? "green" : "gray",
    unit: "MHz",
  };
  return [...rows.slice(0, 9), txFrequencyRow, rows[9]];
}

function buildAlarmLimits(config: Dvor1150aConfig): VorAlarmLimitRow[] {
  return alarmLimitParameters.map((parameter) => {
    const band = config.monitor.alarmLimits[parameter];
    return {
      parameter: monitorParameterLabels[parameter],
      alarmLow: band.alarmLow,
      preAlarmLow: band.preAlarmLow,
      nominal: band.nominal,
      preAlarmHigh: band.preAlarmHigh,
      alarmHigh: band.alarmHigh,
      unit: band.unit,
    };
  });
}

function buildMonitorOffsets(config: Dvor1150aConfig, monitorId: DvorMonitorId): VorMonitorOffsetRow[] {
  const calibration = config.monitor.calibration[monitorId];
  const testGen = config.monitor.testGeneratorCalibration?.[monitorId] ?? testGeneratorDvor1150aCalibration;
  const standby = config.monitor.standbyCalibration?.[monitorId] ?? { txPowerScale: 100, txPowerOffset: 0, txFrequencyErrorOffset: 0 };
  return [
    { parameter: "Azimuth Angle Offset", integral: calibration.azimuthOffset, standby: null, testGen: testGen.azimuthOffset, unit: "°" },
    { parameter: "30 Hz Modulation Scale", integral: calibration.hz30ModulationScale, standby: null, testGen: testGen.hz30ModulationScale, unit: "%" },
    { parameter: "9960 Hz Modulation Scale", integral: calibration.hz9960ModulationScale, standby: null, testGen: testGen.hz9960ModulationScale, unit: "%" },
    { parameter: "9960 Hz Deviation Scale", integral: calibration.deviationScale, standby: null, testGen: testGen.deviationScale, unit: "%" },
    { parameter: "RF Level Offset", integral: calibration.rfLevelOffset, standby: null, testGen: null, unit: "dB" },
    { parameter: "Ident Modulation Scale", integral: calibration.identModulationScale, standby: null, testGen: testGen.identModulationScale, unit: "%" },
    { parameter: "Tx Power Scale", integral: calibration.txPowerScale, standby: standby.txPowerScale, testGen: null, unit: "%" },
    { parameter: "Tx Power Offset", integral: calibration.txPowerOffset, standby: standby.txPowerOffset, testGen: null, unit: "%" },
    { parameter: "Tx Frequency Error Offset", integral: calibration.txFrequencyErrorOffset, standby: standby.txFrequencyErrorOffset, testGen: null, unit: "ppm" },
    { parameter: "Notch Monitor Scale", integral: calibration.notchScale, standby: null, testGen: null, unit: "" },
    { parameter: "Odd Antenna Sideband Return Loss Offset", integral: calibration.oddAntennaReturnLossOffset, standby: null, testGen: null, unit: "dB" },
    { parameter: "Even Antenna Sideband Return Loss Offset", integral: calibration.evenAntennaReturnLossOffset, standby: null, testGen: null, unit: "dB" },
  ];
}

function buildTxNominal(config: Dvor1150aConfig, txId: DvorTransmitterId): VorTxConfigNominal {
  const tx = config.transmitters[txId];
  const keyer = projectDvorKeyer(tx.nominal, { role: "main" }).configuration;
  return {
    audioGenParams: {
      azimuthIndex: tx.nominal.azimuthIndex,
      outputPower: tx.nominal.outputPower,
      voiceModulation: tx.nominal.voiceModulation,
      identModulation: tx.nominal.identModulation,
      referenceModulation: tx.nominal.referenceModulation,
      sboRfLevel: tx.nominal.sboRfLevel,
    },
    ident: { mainIdentCode: tx.nominal.mainIdentCode, standbyIdentCode: tx.nominal.standbyIdentCode },
    keyerInput: {
      mode: tx.nominal.keyerMode,
      keyerInputLevel: keyer.keyerInputLevel,
      windowedKeyingInput: keyer.windowedKeyingInput,
      selfKeyOnLoss: keyer.selfKeyOnLoss,
      shutdownOnLoss: keyer.shutdownOnLoss,
      restartWhenResumed: keyer.restartWhenResumed,
    },
    keyerOutput: { externalKeying: keyer.externalKeying, suppressOnShutdown: keyer.suppressOnShutdown },
  };
}

function buildTxOffsets(config: Dvor1150aConfig): VorTxDualValueRow[] {
  const rows: Array<[string, keyof Dvor1150aConfig["transmitters"]["tx1"]["offsets"], string]> = [
    ["Azimuth Angle Offset", "azimuthAngleOffset", "°"],
    ["Output Power Scale", "outputPowerScale", "%"],
    ["Voice Modulation Scale", "voiceModulationScale", "%"],
    ["Ident Modulation Scale", "identModulationScale", "%"],
    ["Reference Modulation Scale", "referenceModulationScale", "%"],
    ["Carrier PLL Control", "carrierPllControl", "%"],
    ["Carrier-Sideband Phase Offset (Coarse)", "carrierSidebandPhaseOffsetCoarse", "°"],
    ["Carrier-Sideband Phase Offset (Fine)", "carrierSidebandPhaseOffsetFine", "°"],
    ["Sideband 1 Phase Offset", "sideband1PhaseOffset", "°"],
    ["Sideband 2 Phase Offset", "sideband2PhaseOffset", "°"],
    ["Sideband 3 Phase Offset", "sideband3PhaseOffset", "°"],
    ["Sideband 4 Phase Offset", "sideband4PhaseOffset", "°"],
    ["Tx Sideband RF Level Scale", "txSidebandRfLevelScale", "%"],
    ["Sideband 1 RF Level Scale", "sideband1RfLevelScale", "%"],
    ["Sideband 2 RF Level Scale", "sideband2RfLevelScale", "%"],
    ["Sideband 3 RF Level Scale", "sideband3RfLevelScale", "%"],
    ["Sideband 4 RF Level Scale", "sideband4RfLevelScale", "%"],
    ["Sideband 1 VSWR Offset", "sideband1VswrOffset", ":1"],
    ["Sideband 2 VSWR Offset", "sideband2VswrOffset", ":1"],
    ["Sideband 3 VSWR Offset", "sideband3VswrOffset", ":1"],
    ["Sideband 4 VSWR Offset", "sideband4VswrOffset", ":1"],
  ];
  return rows.map(([parameter, key, unit]) => ({
    parameter,
    tx1: config.transmitters.tx1.offsets[key],
    tx2: config.transmitters.tx2.offsets[key],
    unit,
  }));
}

export function readDvorTransmitterRfPower(transmitter: DvorEffectiveTransmitter) {
  const powered = transmitter.onAir || transmitter.load;
  const power = (forward: number, vswr: number) => ({
    forward: powered ? forward : 0,
    reflected: powered ? forward * ((vswr - 1) / (vswr + 1)) ** 2 : 0,
  });
  return {
    // Retain the Audio Generator/RF Monitor reference calibration, distinct
    // from Integral and Standby monitor CCA scale factors.
    carrier: power(transmitter.carrierWatts ?? 70.8 * transmitter.effectiveOutputPower / (70 * 84 / 100), transmitter.carrierVswr),
    sidebands: transmitter.sidebandPower.map((forward, index) => power(forward, transmitter.sidebandVswr[index])),
  };
}

export function hasDvorTransmitterRfOutput(transmitter: DvorEffectiveTransmitter): boolean {
  const { carrier, sidebands } = readDvorTransmitterRfPower(transmitter);
  return carrier.forward > 0 || sidebands.some(band => band.forward > 0);
}

function buildTxPower(
  transmitters: Record<DvorTransmitterId, DvorEffectiveTransmitter>,
  config: Dvor1150aConfig,
): VorTxDualValueRow[] {
  const tx1 = readDvorTransmitterRfPower(transmitters.tx1);
  const tx2 = readDvorTransmitterRfPower(transmitters.tx2);
  return [
    { parameter: "Carrier", tx1: indicatedCarrier(tx1.carrier.forward, transmitters.tx1.load, config.hardwareCalibration), tx2: indicatedCarrier(tx2.carrier.forward, transmitters.tx2.load, config.hardwareCalibration), unit: "Watts" },
    ...[0, 1, 2, 3].map((index) => ({
      parameter: `Sideband #${index + 1}`,
      tx1: transmitters.tx1.indicatedSidebandPower[index],
      tx2: transmitters.tx2.indicatedSidebandPower[index],
      unit: "Watts",
    })),
  ];
}

function buildTxFrequency(transmitters: Record<DvorTransmitterId, DvorEffectiveTransmitter>): VorTxFrequencyRow[] {
  const tx1 = transmitters.tx1.onAir || transmitters.tx1.load ? transmitters.tx1 : null;
  const tx2 = transmitters.tx2.onAir || transmitters.tx2.load ? transmitters.tx2 : null;
  return [
    { parameter: "Carrier Frequency", value1: tx1?.carrierFrequencyMHz ?? null, value2: tx2?.carrierFrequencyMHz ?? null, unit: "MHz" },
    { parameter: "Tx Lower Sideband", value1: tx1 ? tx1.carrierFrequencyMHz - 0.0099 : null, value2: tx2 ? tx2.carrierFrequencyMHz - 0.0099 : null, unit: "MHz" },
    { parameter: "Tx Upper Sideband", value1: tx1 ? tx1.carrierFrequencyMHz + 0.0100 : null, value2: tx2 ? tx2.carrierFrequencyMHz + 0.0100 : null, unit: "MHz" },
    { parameter: "30 Hz AM", value1: tx1 ? 30 : null, value2: tx2 ? 30 : null, unit: "Hz" },
    { parameter: "30 Hz FM", value1: tx1 ? 30 : null, value2: tx2 ? 30 : null, unit: "Hz" },
    { parameter: "Sideband Frequency", value1: tx1 ? 9961 : null, value2: tx2 ? 9961 : null, unit: "Hz" },
  ];
}

function buildTxVswr(transmitters: Record<DvorTransmitterId, DvorEffectiveTransmitter>, config: Dvor1150aConfig): VorTxVswrRow[] {
  const tx1 = transmitters.tx1.onAir || transmitters.tx1.load ? transmitters.tx1 : null;
  const tx2 = transmitters.tx2.onAir || transmitters.tx2.load ? transmitters.tx2 : null;
  return [
    {
      parameter: "Carrier",
      value1: tx1 && tx1.carrierWatts !== 0 ? tx1.load ? tx1.carrierVswr : indicatedCarrierVswr(tx1.carrierVswr, config.hardwareCalibration) : null,
      value2: tx2 && tx2.carrierWatts !== 0 ? tx2.load ? tx2.carrierVswr : indicatedCarrierVswr(tx2.carrierVswr, config.hardwareCalibration) : null,
    },
    ...[0, 1, 2, 3].map((index) => ({
      parameter: `Sideband #${index + 1}`,
      value1: tx1?.sidebandVswr[index] ?? null,
      value2: tx2?.sidebandVswr[index] ?? null,
    })),
  ];
}

function transmitterAlertIndicator(
  parameter: string,
  transmitterId: DvorTransmitterId,
  config: Dvor1150aConfig,
  transmitter: DvorEffectiveTransmitter,
): VorIndicatorColor {
  const tx = config.transmitters[transmitterId];
  if (parameter === "Carrier VSWR") return tx.faults.carrierVswr ? "red" : "green";
  if (parameter === "Carrier Overtemp") return tx.faults.overtemperature ? "red" : "green";
  if (parameter === "Carrier Overpower") {
    return transmitter.effectiveOutputPower > config.monitor.alarmLimits.txPower.alarmHigh ? "red" : "green";
  }
  if (parameter.startsWith("SB") && parameter.endsWith("PLL")) {
    return tx.faults.frequencyError ? "red" : "green";
  }
  return "green";
}

function buildTransmitterAlertRows(
  rows: VorPmdtData["txAlerts"],
  config: Dvor1150aConfig,
  transmitters: Record<DvorTransmitterId, DvorEffectiveTransmitter>,
): VorPmdtData["txAlerts"] {
  return rows.map((row) => ({
    ...row,
    tx1: transmitterAlertIndicator(row.name, "tx1", config, transmitters.tx1),
    tx2: transmitterAlertIndicator(row.name, "tx2", config, transmitters.tx2),
  }));
}

function buildSystemPowerRows(
  rows: VorPmdtData["systemPowerStatus"],
  config: Dvor1150aConfig,
  transmitters: Record<DvorTransmitterId, DvorEffectiveTransmitter>,
): VorPmdtData["systemPowerStatus"] {
  const powerIndicator = (rowName: string, transmitterId: DvorTransmitterId): VorIndicatorColor => {
    const tx = config.transmitters[transmitterId];
    if (rowName === "Carrier PA") {
      return tx.faults.carrierVswr || tx.faults.overtemperature || transmitters[transmitterId].carrierWatts === 0 ? "red" : "green";
    }
    return transmitterAlertIndicator("SB1 PLL", transmitterId, config, transmitters[transmitterId]);
  };
  return rows.map((row) => ({
    ...row,
    tx1: row.name === "Carrier PA" || row.name === "Sideband 1/2 PA" || row.name === "Sideband 3/4 PA"
      ? powerIndicator(row.name, "tx1")
      : row.tx1,
    tx2: row.name === "Carrier PA" || row.name === "Sideband 1/2 PA" || row.name === "Sideband 3/4 PA"
      ? powerIndicator(row.name, "tx2")
      : row.tx2,
  }));
}

function applyActiveTransmitterAlerts(
  data: VorPmdtData,
  config: Dvor1150aConfig,
  transmitters: Record<DvorTransmitterId, DvorEffectiveTransmitter>,
  groundChecks: Record<DvorTransmitterId, DvorGroundCheckResult>,
  transmitterId?: DvorTransmitterId,
): void {
  const activeId = transmitterId ?? chooseActiveTransmitter(transmitters) ?? "tx1";
  const tx = config.transmitters[activeId];
  const transmitter = transmitters[activeId];
  const groundCheck = groundChecks[activeId];
  const sidebandAlarm = config.monitor.sidebandVswr.alarm;
  const phaseFault = groundCheck.errorSpread > 0.5;
  const unaligned = transmitter.carrierWatts !== undefined && transmitter.carrierWatts > 0
    && tx.offsets.carrierSidebandPhaseOffsetFine !== referenceSidebandSettings[activeId].phaseFine;
  const txPowerFault = transmitter.effectiveOutputPower > config.monitor.alarmLimits.txPower.alarmHigh
    || (transmitter.carrierWatts !== undefined && transmitter.carrierWatts < config.monitor.alarmLimits.txPower.alarmLow);

  data.txSystemAlerts = data.txSystemAlerts.map((alert) => ({
    ...alert,
    indicator: ["Audio Generator Disabled", "Transmitter Disabled"].includes(alert.label) && !transmitter.enabled
      ? "red"
      : alert.indicator,
  }));
  data.txCarrierPaAlerts = data.txCarrierPaAlerts.map((alert) => ({
    ...alert,
    indicator:
      (alert.label === "Carrier Power" && activeId === "tx1" && config.simulation.csbTx1 === "failed")
      || (alert.label === "Carrier Reflected Power" && tx.faults.carrierVswr)
      || (alert.label === "Carrier Frequency" && tx.faults.frequencyError)
      || (alert.label === "PA Thermal Shutdown" && tx.faults.overtemperature)
      || (alert.label === "Carrier Forward Power" && txPowerFault)
      || (alert.label === "CSB to SBO Phase Control" && (phaseFault || unaligned))
        ? "red"
        : alert.indicator,
  }));
  data.txSynthesizerAlerts = data.txSynthesizerAlerts.map((alert) => ({
    ...alert,
    indicator: tx.faults.frequencyError && ["Carrier Phase Error", "LSB Unlocked", "USB Unlocked"].includes(alert.label)
      ? "red"
      : alert.indicator,
  }));
  data.txSidebandPaAlerts = data.txSidebandPaAlerts.map((alert) => {
    const sidebandMatch = alert.label.match(/^Sideband (\d+)/);
    const sidebandIndex = sidebandMatch ? Number(sidebandMatch[1]) - 1 : -1;
    const sidebandFault = sidebandIndex >= 0 && transmitter.sidebandVswr[sidebandIndex] >= sidebandAlarm;
    const phaseOrForwardFault = sidebandIndex >= 0 && (
      (alert.label.endsWith("Phase") && phaseFault)
      || (alert.label.endsWith("Forward Power") && (transmitter.onAir || transmitter.load) && transmitter.sidebandPower[sidebandIndex] <= 0)
    );
    return {
      ...alert,
      indicator: tx.faults.carrierVswr || sidebandFault || phaseOrForwardFault ? "red" : alert.indicator,
    };
  });
}

function buildIntegrity(config: Dvor1150aConfig): Dvor1150aSnapshot["integrity"] {
  const result = {} as Dvor1150aSnapshot["integrity"];
  for (const parameter of numericLimitParameters) {
    const band = config.monitor.alarmLimits[parameter];
    // The manual treats integrity testing as a configurable monitor function.
    // When it is disabled there is no completed test value to display; NaN is
    // intentionally converted to --- by the test-results screen.
    result[integrityKey(parameter)] = config.monitor.integrity.enabled
      ? calculateIntegrityTestValues(band)
      : {
          lowLimitLowTest: Number.NaN,
          lowLimitHighTest: Number.NaN,
          highLimitLowTest: Number.NaN,
          highLimitHighTest: Number.NaN,
        };
  }
  return result;
}

function integrityKey(parameter: NumericLimitParameter): keyof Dvor1150aSnapshot["integrity"] {
  const map: Record<NumericLimitParameter, keyof Dvor1150aSnapshot["integrity"]> = {
    hz30Modulation: "30HzModulation",
    hz9960Modulation: "9960HzModulation",
    deviation: "9960HzDeviation",
    rfLevel: "RFLevel",
    txPower: "TxPower",
    txFrequencyError: "TxFrequencyError",
    identModulation: "IdentModulation",
  };
  return map[parameter];
}

export function calculateIntegrityTestValues(band: DvorAlarmBand): DvorIntegrityTestResult {
  return {
    lowLimitLowTest: band.alarmLow - (band.nominal - band.alarmLow) / 10,
    lowLimitHighTest: band.alarmLow + (band.nominal - band.alarmLow) / 10,
    highLimitLowTest: band.alarmHigh - (band.alarmHigh - band.nominal) / 10,
    highLimitHighTest: band.alarmHigh + (band.alarmHigh - band.nominal) / 10,
  };
}

function buildValidation(config: Dvor1150aConfig): DvorConfigValidationIssue[] {
  const issues: DvorConfigValidationIssue[] = [];
  if (config.station.frequencyMHz < 108 || config.station.frequencyMHz > 118) {
    issues.push({ fieldId: "station.frequencyMHz", message: "DVOR frequency must be between 108 and 118 MHz.", severity: "error" });
  }
  for (const parameter of numericLimitParameters) {
    const band = config.monitor.alarmLimits[parameter];
    if (!(band.alarmLow < band.preAlarmLow && band.preAlarmLow <= band.nominal && band.nominal <= band.preAlarmHigh && band.preAlarmHigh < band.alarmHigh)) {
      issues.push({ fieldId: `monitor.alarmLimits.${parameter}`, message: `${monitorParameterLabels[parameter]} limits must follow Alarm < Pre-alarm ≤ Nominal ≤ Pre-alarm < Alarm.`, severity: "error" });
    }
  }
  if (config.monitor.azimuthLimits.preAlarm <= 0 || config.monitor.azimuthLimits.alarm <= config.monitor.azimuthLimits.preAlarm) {
    issues.push({ fieldId: "monitor.azimuthLimits", message: "Azimuth pre-alarm must be positive and lower than the alarm range.", severity: "error" });
  }
  const active = DVOR_TRANSMITTER_IDS.filter((id) => (
    !(config.station.transmitterConfig === "Single Transmitter" && id === "tx2")
    && config.transmitters[id].onAir
    && config.transmitters[id].enabled
    && !config.transmitters[id].faults.disabled
  ));
  if (active.length > 1) {
    issues.push({ fieldId: "transmitters", message: "Only one transmitter can be on-air in a dual-DVOR configuration.", severity: "warning" });
  }
  if (active.length === 0) {
    issues.push({ fieldId: "transmitters", message: "No healthy transmitter is currently on-air.", severity: "warning" });
  }
  return issues;
}

/**
 * Ground-check error is modelled as the usual quadrantal/octantal harmonics.
 * The zero-offset defaults remain a flat trace like the reference PMDT, while
 * phase, PLL and azimuth offsets become visible immediately in the test view.
 */
export function buildDvorGroundCheck(
  config: Dvor1150aConfig,
  transmitterId: DvorTransmitterId,
): DvorGroundCheckResult {
  const offsets = config.transmitters[transmitterId].offsets;
  // The supplied PMDT capture is a calibrated zero-error ground-check view.
  // Keep that reference state flat while still exposing changes to the
  // transmitter phase/azimuth controls as measurable ground-check errors.
  const reference = transmitterId === "tx1"
    ? {
        sideband1PhaseOffset: -1,
        sideband2PhaseOffset: 1,
        sideband3PhaseOffset: 0,
        sideband4PhaseOffset: 0,
        carrierSidebandPhaseOffsetCoarse: 180,
        carrierSidebandPhaseOffsetFine: 33,
        azimuthAngleOffset: 0,
        carrierPllControl: 12.5,
      }
    : {
        sideband1PhaseOffset: 0,
        sideband2PhaseOffset: 0,
        sideband3PhaseOffset: 2,
        sideband4PhaseOffset: -2,
        carrierSidebandPhaseOffsetCoarse: 90,
        carrierSidebandPhaseOffsetFine: -16,
        azimuthAngleOffset: 0,
        carrierPllControl: 11.5,
      };
  const quadrantal = {
    amplitude: (
      (offsets.sideband1PhaseOffset - offsets.sideband3PhaseOffset)
      - (reference.sideband1PhaseOffset - reference.sideband3PhaseOffset)
    ) / 10,
    phase: offsets.carrierSidebandPhaseOffsetCoarse - reference.carrierSidebandPhaseOffsetCoarse,
  };
  const octantal = {
    amplitude: (
      (offsets.sideband2PhaseOffset - offsets.sideband4PhaseOffset)
      - (reference.sideband2PhaseOffset - reference.sideband4PhaseOffset)
    ) / 10,
    phase: offsets.carrierSidebandPhaseOffsetFine - reference.carrierSidebandPhaseOffsetFine,
  };
  const bias = (offsets.azimuthAngleOffset - reference.azimuthAngleOffset) * 0.1
    + (offsets.carrierPllControl - reference.carrierPllControl) * 0.01;
  const stationErrors = groundCheckAzimuths.map((azimuth) => {
    const radians = Math.PI / 180;
    return bias
      + quadrantal.amplitude * Math.cos((2 * azimuth + quadrantal.phase) * radians)
      + octantal.amplitude * Math.cos((4 * azimuth + octantal.phase) * radians);
  });
  const errorSpread = Math.max(...stationErrors) - Math.min(...stationErrors);
  return { stationErrors, errorSpread, quadrantal, octantal, bias };
}

export function projectDvor1150aKeyers(
  config: Dvor1150aConfig,
  mainId: DvorTransmitterId | null,
  observations?: import("./config-types").DvorKeyerObservations,
): Dvor1150aSnapshot["keyers"] {
  return Object.fromEntries(DVOR_TRANSMITTER_IDS.map(id => [id,
    projectDvorKeyer(config.transmitters[id].nominal, {
      ...observations?.[id],
      role: id === mainId ? "main" : "standby",
      shutdownCause: observations?.[id]?.shutdownCause
        ?? (!effectiveTransmitter(config, id).enabled ? "other" : undefined),
    }),
  ])) as Dvor1150aSnapshot["keyers"];
}

export function buildDvor1150aSnapshot(
  config: Dvor1150aConfig,
  baseline = cloneDefaultVorPmdtData(),
  mainTransmitter?: DvorTransmitterId,
  keyerObservations?: import("./config-types").DvorKeyerObservations,
  excludedMonitors: readonly import("./config-types").DvorMonitorId[] = [],
): Dvor1150aSnapshot {
  const data = structuredClone(baseline);
  const effectiveTransmitters = {
    tx1: effectiveTransmitter(config, "tx1"),
    tx2: effectiveTransmitter(config, "tx2"),
  };
  const activeId = chooseActiveTransmitter(effectiveTransmitters);
  const mainId = mainTransmitter ?? activeId;
  const active = activeId ? effectiveTransmitters[activeId] : null;
  const monitors = {
    mon1: monitorResult(config, "mon1", active, baseline.notchData),
    mon2: monitorResult(config, "mon2", active, baseline.notchData),
  };
  // Annunciate either installed/enabled monitor's measured condition. Voting
  // and Bypass govern protection actions, not visibility of a bad measurement.
  const monitoredParameters = Object.values(monitors)
    .filter((monitor) => monitor.enabled)
    .flatMap((monitor) => Object.values(monitor.parameters));
  const monitorAnnunciation = {
    preAlarm: monitoredParameters.some(parameter => parameter.status === "warning" && !parameter.executiveAlarm),
    alarm: monitoredParameters.some((parameter) => parameter.status === "alarm"),
  };
  const monitorOffsets = {
    mon1: buildMonitorOffsets(config, "mon1"),
    mon2: buildMonitorOffsets(config, "mon2"),
  };
  const groundChecks = {
    tx1: buildDvorGroundCheck(config, "tx1"),
    tx2: buildDvorGroundCheck(config, "tx2"),
  };
  const transmitterStatus = Object.fromEntries(DVOR_TRANSMITTER_IDS.map((id) => {
    const statusData = structuredClone(baseline);
    applyActiveTransmitterAlerts(statusData, config, effectiveTransmitters, groundChecks, id);
    return [id, {
      txSystemAlerts: statusData.txSystemAlerts,
      txCarrierPaAlerts: statusData.txCarrierPaAlerts,
      txSynthesizerAlerts: statusData.txSynthesizerAlerts,
      txSidebandPaAlerts: statusData.txSidebandPaAlerts,
    }];
  })) as Dvor1150aSnapshot["transmitterStatus"];
  const primaryHealthy = monitors.mon1.healthy;
  const hasSecondaryMonitor = config.station.monitorConfig === "Dual Monitors";
  // An absent second monitor is excluded from voting; represent it as healthy
  // in the aggregate result while preserving `monitors.mon2.enabled = false`.
  const secondaryHealthy = hasSecondaryMonitor ? monitors.mon2.healthy : true;
  const votingMonitors = DVOR_MONITOR_IDS.filter(id => (id === "mon1" || hasSecondaryMonitor) && !excludedMonitors.includes(id)).map(id => monitors[id]);
  const votedSourceAlarm = (severity: "primary" | "secondary") => DVOR_MONITOR_PARAMETERS.some(parameter => {
    const route = config.monitor.routing[parameter];
    if (!route[severity] || (severity === "secondary" && route.primary)) return false;
    // PDF90: the same-source AND/OR condition applies to both severities.
    // Disabled installed CCAs assert every source; pre-alarm is never executive.
    const votes = votingMonitors.map(monitor => !monitor.enabled || monitor.parameters[parameter].executiveAlarm === true);
    return config.monitor.votingLogic === "AND" ? votes.every(Boolean) : votes.some(Boolean);
  });
  const primarySourceAlarm = votingMonitors.length === 0 || votedSourceAlarm("primary");
  const systemHealthy = !primarySourceAlarm;
  const alarmRequestsTransfer = config.monitor.transfer === "on Any Alarm"
    ? primarySourceAlarm || votedSourceAlarm("secondary")
    : config.monitor.transfer === "on Primary Alarm" && primarySourceAlarm;
  // Bypass is a maintenance interlock: alarms remain visible, but they must
  // not request an automatic transmitter transfer until the bypass is released.
  const transferRequested = !config.simulation.integralMonitorBypass && alarmRequestsTransfer;

  data.connected = config.simulation.connected;
  const generatorAlert = (id: DvorTransmitterId) => {
    if (id === "tx1" && config.simulation.csbTx1 === "failed") return true;
    const tx = effectiveTransmitters[id];
    const status = transmitterStatus[id];
    return (tx.onAir || tx.load) && [status.txCarrierPaAlerts, status.txSynthesizerAlerts, status.txSidebandPaAlerts]
      .some(group => group.some(item => item.indicator === "red" || item.indicator === "yellow"));
  };
  const agen1 = generatorAlert("tx1"), agen2 = generatorAlert("tx2");
  const standbyOnAir = activeId !== null && activeId !== mainId;
  data.alert = config.simulation.alert || monitorAnnunciation.preAlarm || agen1 || agen2 || standbyOnAir;
  data.local = config.simulation.local;
  data.timestamp = config.simulation.timestamp;
  data.integralData = buildIntegralData(monitors, active);
  data.vswrData = [...monitors.mon1.sidebandVswr];
  data.alarmLimits = buildAlarmLimits(config);
  data.monitorAzimuthLimits = { ...config.monitor.azimuthLimits };
  data.monitorTimers = { ...config.monitor.timers };
  data.monitorAntennas = (["mon1", "mon2"] as const).map((monitorId) => {
    const antenna = config.monitor.antennas[monitorId];
    return {
      monitor: antenna.monitor,
      enabled: monitors[monitorId].enabled,
      inputAttenuation: antenna.inputAttenuation,
      azimuthAngle: antenna.azimuthAngle,
      secondAntennaEnabled: antenna.secondAntennaEnabled,
      secondInputAttenuation: antenna.secondInputAttenuation,
      secondAzimuthAngle: antenna.secondAzimuthAngle,
    };
  });
  data.monitorOffsets = monitorOffsets.mon1;
  data.notchData = active && active.carrierWatts !== 0 ? data.notchData.map((row) => ({
    ...row,
    // Raw notch is a normalized detector level (100% is the reference
    // detector gain); calibration is then applied per monitor CCA.
    mon1: row.mon1
      * config.monitor.rawMeasurements.mon1.notchMonitor / 100
      * config.monitor.calibration.mon1.notchScale / 100,
    mon2: row.mon2
      * config.monitor.rawMeasurements.mon2.notchMonitor / 100
      * config.monitor.calibration.mon2.notchScale / 100,
  })) : [];
  data.monitorConfigGeneral = Object.entries(config.monitor.routing)
    .filter(([parameter]) => parameter !== "azimuth")
    .map(([parameter, routing]) => ({
    parameter: monitorParameterLabels[parameter as DvorMonitorParameter],
    primary: routing.primary,
    secondary: routing.secondary,
    ...(parameter === "notchMonitor" || parameter === "sidebandVswr" ? { isCheckbox: true, checked: routing.primary || routing.secondary } : {}),
    }));
  data.systemPowerStatus = buildSystemPowerRows(data.systemPowerStatus, config, effectiveTransmitters);
  // Discrete indications only: do not invent voltages for a failed supply.
  const incident = config.simulation.incident;
  if (incident === "lvps1" || incident === "bcps2") {
    data.alert = true;
    data.systemPowerStatus = data.systemPowerStatus.map(row => {
      if (incident === "lvps1" && row.name === "LVPS") return { ...row, tx1: "red" };
      if (incident === "bcps2" && row.name === "BCPS PS") return { ...row, tx2: "red" };
      return row;
    });
  }
  // Fig. 3-10: individual monitor indications, not the LCU transfer vote.
  // Never copy unrelated File System / Backplane faults from the sample screen.
  // projectDvorMonitorTests overlays real integrity/communication events later.
  data.generalAlerts = data.generalAlerts.map(row => {
    if (row.id === "rms-digital-io" && (incident === "lvps1" || incident === "bcps2")) return { ...row, checked: true };
    if (row.id === "local-mode") return { ...row, checked: data.local };
    if (row.id === "standby-tx") return { ...row, checked: standbyOnAir };
    return row;
  });
  const monitorFlag = (monitor: DvorMonitorResult, label: string) => {
    if (!monitor.enabled) return false;
    if (label === "Maintenance Alert") return monitor.parameters.rfLevel.value === "LOW";
    if (label === "Primary Alarm") return monitor.primaryAlarm;
    if (label === "Secondary Alarm") return monitor.secondaryAlarm;
    return label === "Pre-Alarm" && Object.values(monitor.parameters)
      .some(result => result.status === "warning" && !result.executiveAlarm);
  };
  data.monitorAgenAlerts = data.monitorAgenAlerts.map(({ label }) => ({
    label, mon1: monitorFlag(monitors.mon1, label), mon2: monitorFlag(monitors.mon2, label),
    agen1: label === "Maintenance Alert" && agen1, agen2: label === "Maintenance Alert" && agen2,
  }));
  data.txAlerts = buildTransmitterAlertRows(data.txAlerts, config, effectiveTransmitters);
  applyActiveTransmitterAlerts(data, config, effectiveTransmitters, groundChecks);
  data.txPower = buildTxPower(effectiveTransmitters, config);
  data.txFrequency = buildTxFrequency(effectiveTransmitters);
  data.txVswr = buildTxVswr(effectiveTransmitters, config);
  const ac = readDvorAcMonitor();
  data.rmsVoltageData = data.rmsVoltageData.map(row => row.parameter === "AC Input" ? { ...row, volts: ac.volts } : row);
  data.rmsCurrentData = data.rmsCurrentData.map(row => row.parameter === "AC Input" ? { ...row, amps: ac.amps } : row);
  data.txConfigNominal = buildTxNominal(config, "tx1");
  data.txOffsets = buildTxOffsets(config);
  data.rmsConfigGeneral = {
    ...data.rmsConfigGeneral,
    monitorIntegrityTestsEnabled: config.monitor.integrity.enabled,
    votingLogic: config.monitor.votingLogic,
    transfer: config.monitor.transfer,
    automaticRestartsEnabled: config.station.automaticRestartsEnabled ?? false,
    firstRestartDelay: config.station.firstRestartDelay ?? 50,
    numberOfAutomaticRestarts: 2,
  };
  data.rmsConfigStation = {
    stationType: config.station.stationType,
    transmitterConfig: config.station.transmitterConfig,
    monitorConfig: config.station.monitorConfig,
    stationDescription: config.station.stationDescription,
    transmitterFrequency: `${config.station.frequencyMHz.toFixed(1)} MHz`,
  };
  data.rmsStatus = {
    ...data.rmsStatus,
    localControlMode: config.simulation.local,
    // The LCU maintenance lamp is not a copy of every sidebar pre-alarm
    // or manual antenna selection (notably during an LCU reset).
    maintenanceAlert: config.simulation.alert || agen1 || agen2 || !systemHealthy || incident === "lvps1" || incident === "bcps2",
    remoteControlEnabled: config.simulation.connected,
    rcsuConnectionEnabled: config.simulation.connected,
    rcsuCommunicationError: !config.simulation.connected,
  };
  data.rmsMonitorTransmitterStatus = {
    ...data.rmsMonitorTransmitterStatus,
    // The runtime protection state reports completed shutdowns, not votes.
    monitorAlarmShutdown: false,
    enabledMonitors: {
      monitor1: monitors.mon1.enabled && !excludedMonitors.includes("mon1"),
      monitor2: monitors.mon2.enabled && !excludedMonitors.includes("mon2"),
    },
    // Fig. 3-7 groups by signal source (Integral / Standby), not CCA.
    monitors: data.rmsMonitorTransmitterStatus.monitors.map(row => ({
      ...row,
      bypass: row.name === "Integral" && config.simulation.integralMonitorBypass,
      primaryAlarm: row.name === "Integral" && votingMonitors.some(m => m.primaryAlarm),
      secondaryAlarm: row.name === "Integral" && votingMonitors.some(m => m.secondaryAlarm),
    })),
    antennaSelect: activeId === "tx2" ? 2 : 1,
    mainSelect: mainId === "tx2" ? 2 : 1,
    transmitterOn: {
      tx1: effectiveTransmitters.tx1.onAir || effectiveTransmitters.tx1.load,
      tx2: effectiveTransmitters.tx2.onAir || effectiveTransmitters.tx2.load,
    },
  };

  // Fig. 3-1 follows the on-air transmitter, not the Main preference.
  const sidebarMonitor = activeId === "tx2" && hasSecondaryMonitor ? monitors.mon2 : monitors.mon1;
  for (const parameter of DVOR_MONITOR_PARAMETERS) {
    const row = sidebarMonitor.parameters[parameter];
    const key = parameterToSidebarKey(parameter);
    if (key) data.sidebarParams[key] = { value: row.value, status: toParameterStatus(row.indicator) };
  }

  data.monitorIntegral = {
    normal: systemHealthy,
    priAlarm: votingMonitors.some(monitor => monitor.primaryAlarm),
    secAlarm: votingMonitors.some(monitor => monitor.secondaryAlarm),
    bypass: config.simulation.integralMonitorBypass,
  };
  data.transmitters = {
    tx1: transmitterSidebarState(effectiveTransmitters.tx1, "tx1", mainId, activeId),
    tx2: transmitterSidebarState(effectiveTransmitters.tx2, "tx2", mainId, activeId),
  };

  return {
    data,
    mainTransmitter: mainId,
    effectiveTransmitters,
    transmitterStatus,
    keyers: projectDvor1150aKeyers(config, mainId, keyerObservations),
    monitors,
    monitorAnnunciation,
    monitorOffsets,
    standbyMonitors: Object.fromEntries(DVOR_MONITOR_IDS.map(id => {
      const standbyId = DVOR_TRANSMITTER_IDS.find(tx => effectiveTransmitters[tx].load) ?? null;
      const calibration = config.monitor.standbyCalibration?.[id] ?? { txPowerScale: 100, txPowerOffset: 0, txFrequencyErrorOffset: 0 };
      return [id, {
        transmitter: standbyId,
        txPower: standbyId ? effectiveTransmitters[standbyId].effectiveOutputPower * calibration.txPowerScale / 100 : 0,
        txFrequencyError: standbyId ? config.transmitters[standbyId].frequencyErrorPpm + calibration.txFrequencyErrorOffset : 0,
      }];
    })) as Dvor1150aSnapshot["standbyMonitors"],
    testGeneratorResults: Object.fromEntries(DVOR_MONITOR_IDS.map(id => {
      const calibration = config.monitor.testGeneratorCalibration?.[id] ?? testGeneratorDvor1150aCalibration;
      const generator = config.monitor.testGenerator ?? defaultDvorTestGenerator;
      // Retain the supplied reference detector readings; calibration applies
      // offset/scale to this readout, never transmitter or signal-in-space RF.
      return [id, {
        azimuth: ((generator.azimuth - 0.03 + calibration.azimuthOffset) % 360 + 360) % 360,
        hz30Modulation: generator.hz30Modulation * calibration.hz30ModulationScale / 100,
        hz9960Modulation: (generator.hz9960Modulation + 0.1) * calibration.hz9960ModulationScale / testGeneratorDvor1150aCalibration.hz9960ModulationScale,
        deviation: (generator.deviation - 0.03) * calibration.deviationScale / 100,
        identModulation: generator.identModulation * 0.94 * calibration.identModulationScale / 100,
      }];
    })) as Dvor1150aSnapshot["testGeneratorResults"],
    groundChecks,
    voting: {
      logic: config.monitor.votingLogic,
      primaryHealthy,
      secondaryHealthy,
      systemHealthy,
      transferRequested,
      activeTransmitter: activeId,
    },
    integrity: buildIntegrity(config),
    validation: buildValidation(config),
  };
}

function parameterToSidebarKey(parameter: DvorMonitorParameter): string | null {
  const map: Partial<Record<DvorMonitorParameter, string>> = {
    azimuth: "azimuth",
    hz30Modulation: "hz30Mod",
    hz9960Modulation: "hz9960Mod",
    deviation: "deviation",
    rfLevel: "rfLevel",
  };
  return map[parameter] ?? null;
}

function transmitterSidebarState(
  transmitter: DvorEffectiveTransmitter,
  transmitterId: DvorTransmitterId,
  mainId: DvorTransmitterId | null,
  antennaId: DvorTransmitterId | null,
) {
  return {
    // Main identifies the logical primary transmitter, independently from
    // the relay's current Antenna route during an automatic transfer.
    // Alarm state is shown by the monitor/alarm indicators; these route cells
    // stay green so Main/Antenna/Off can be compared independently.
    main: transmitterId === mainId && transmitter.enabled ? "green" as const : "gray" as const,
    antenna: transmitterId === antennaId && transmitter.onAir ? "green" as const : "gray" as const,
    load: transmitter.load ? "green" as const : "gray" as const,
    off: !transmitter.enabled || (!transmitter.onAir && !transmitter.load) ? "red" as const : "gray" as const,
  };
}

export function createDefaultDvor1150aSnapshot(): Dvor1150aSnapshot {
  return buildDvor1150aSnapshot(createDefaultDvor1150aConfig());
}
