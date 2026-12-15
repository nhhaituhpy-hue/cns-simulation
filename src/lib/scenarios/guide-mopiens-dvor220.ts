import type { PracticeGuideStep } from "@/components/scenario/practice-guide";
import { reduceDvor220Command } from "@/modules/operations/dvor-220/domain/commands";
import { createDefaultDvor220Configuration } from "@/modules/operations/dvor-220/domain/defaults";
import { advanceDvor220Time, deriveDvor220Snapshot, isDvor220MonitorChannelEnabled } from "@/modules/operations/dvor-220/domain/engine";
import { hasDvor220ControlOwnership, isDvor220LocalConnection } from "@/modules/operations/dvor-220/domain/permissions";
import { evaluateDvor220Scenario } from "@/modules/operations/dvor-220/domain/scenario";
import {
  DVOR220_MONITOR_CHANNEL_IDS, DVOR220_RF_OUTPUT_IDS, DVOR220_TRANSMITTER_IDS,
  type Dvor220Configuration, type Dvor220DeviceState,
} from "@/modules/operations/dvor-220/domain/types";
import { bypass, nextSetupEdit, solved, type Edit } from "./guide-mopiens";

const station = "Setup → Station Setup";
const transmitter = "Setup → Transmitter → Transmitter Setup";
const monitor = "Setup → Monitor → Monitor Setup";
const local = { id: "local", text: "View → LMI → SETUP → Keylock Control → LOCAL." };
const wait = { id: "average", text: "Chờ Monitor lấy đủ mẫu và ổn định số đo trước khi chuyển Auto." };

function setupEdits(state: Dvor220DeviceState, assigned: Dvor220Configuration) {
  const defaults = createDefaultDvor220Configuration();
  const running = state.configuration.running;
  const edits: Edit<Dvor220Configuration>[] = [];
  const add = (id: string, path: string, value: string, write: Edit<Dvor220Configuration>["write"]) =>
    edits.push({ id, text: `${path}: đặt ${value}.`, write });
  if (running.monitor.measurementAverageCount < assigned.monitor.measurementAverageCount) {
    const count = assigned.monitor.measurementAverageCount;
    add("average-count", `${monitor} → Average Count`, `${count} mẫu`, c => { c.monitor.measurementAverageCount = count; });
  }
  for (const id of DVOR220_MONITOR_CHANNEL_IDS) {
    const channel = assigned.monitor.channels[id];
    const path = `${monitor} → ${id.toUpperCase()}`;
    add(`${id}.type`, `${path} → Type`, channel.type, c => { c.monitor.channels[id].type = channel.type; });
    add(`${id}.action`, `${path} → Executive Action`, channel.executiveAction ? "ON" : "OFF",
      c => { c.monitor.channels[id].executiveAction = channel.executiveAction; });
  }
  const channel = DVOR220_MONITOR_CHANNEL_IDS.find(id => isDvor220MonitorChannelEnabled(assigned, id));
  if (!channel) return edits;
  const limits = assigned.monitor.channels[channel].limits;
  const watts = assigned.transmitterLimits.carrierPower.nominal;
  add("station.carrierPowerW", `${station} → Carrier Power`, `${watts} W`, c => { c.station.carrierPowerW = watts; });
  const mhz = limits.carrierFrequency.nominal;
  add("station.frequencyMHz", `${station} → Frequency`, `${mhz} MHz`, c => { c.station.frequencyMHz = mhz; });
  const modulation = [
    ["azimuthOffsetDeg", "useStationAzimuth", "Azimuth Offset", "Azimuth Offset → Azimuth", "°", "bearingError"],
    ["am30HzPercent", "useStationModulation", "30 Hz AM", "Modulation Depth → 30Hz", "%", "am30Hz"],
    ["identModulationPercent", "useStationIdent", "IDENT Modulation", "Modulation Depth → IDENT", "%", "ident1020Hz"],
  ] as const;
  for (const [key, inherited, label, , unit, parameter] of modulation) {
    if (!DVOR220_TRANSMITTER_IDS.some(id => running.transmitters[id][inherited])) continue;
    const target = limits[parameter].nominal;
    add(`station.${key}`, `${station} → ${label}`, `${target} ${unit}`, c => { c.station[key] = target; });
  }
  for (const id of DVOR220_TRANSMITTER_IDS) {
    const tx = running.transmitters[id];
    const path = `${transmitter} → ${id.toUpperCase()}`;
    const factors = state.calibration.transmitterSetpointFactors[id];
    const displayed = (target: number, factor: number) => Number((target / factor).toPrecision(12));
    for (const [key, inherited, , label, unit, parameter] of modulation) {
      if (tx[inherited]) continue;
      const target = limits[parameter].nominal;
      const factor = parameter === "bearingError" ? 1 : factors[parameter];
      add(`${id}.${key}`, `${path} → ${label}`, `${displayed(target, factor)} ${unit}`, c => { c.transmitters[id][key] = target; });
    }
    const nominal = defaults.transmitters[id];
    add(`${id}.carrierScalePercent`, `${path} → Output Power → Carrier`, `${displayed(nominal.carrierScalePercent, factors.carrier)} %`,
      c => { c.transmitters[id].carrierScalePercent = nominal.carrierScalePercent; });
    for (const [output, label] of [["usbCos", "USB COS"], ["usbSin", "USB SIN"], ["lsbCos", "LSB COS"], ["lsbSin", "LSB SIN"]] as const) {
      const target = nominal.sidebandPowerW[output];
      add(`${id}.${output}`, `${path} → Output Power → ${label}`, `${displayed(target, factors[output])} W`,
        c => { c.transmitters[id].sidebandPowerW[output] = target; });
    }
  }
  return edits;
}

export function getDvor220GuideStep(state: Dvor220DeviceState): PracticeGuideStep | null {
  const definition = state.scenario.definition;
  if (!state.scenario.active || !definition) return null;
  const snapshot = deriveDvor220Snapshot(state);
  const result = evaluateDvor220Scenario(state, snapshot);
  if (result.solved) return solved;
  if (!result.correctable) return { id: "blocked", text: `Báo giảng viên: ${result.blockers[0]}` };
  const { running, draft, draftDirty } = state.configuration;
  if (!state.connection.connected || !isDvor220LocalConnection(state)) {
    return { id: "connect", text: `File → ${state.connection.connected ? "Reconnect" : "Connect"} → LAB-VOR Local Ethernet.` };
  }
  if (!state.session.username) return { id: "login", text: "File → Login: đăng nhập PMDT với quyền Level 2 hoặc 3." };
  if (state.session.level < 2) return { id: "logout", text: "File → Logout để đổi sang tài khoản PMDT Level 2 hoặc 3." };
  if (!hasDvor220ControlOwnership(state)) return local;
  const pending = result.checks.filter(check => !check.passed);
  if (pending.every(check => check.id === "monitor-auto")) {
    if (state.keylock === "MAINT") return local;
    return { id: "auto", text: "Tools → Monitor Bypass → Set Both Auto (MON1 và MON2)." };
  }
  if (Object.values(snapshot.monitors).some(m => Object.values(m.channels).some(c => c.stabilizing))) return wait;
  if (!snapshot.effectiveMonitorBypass) return bypass;
  const assigned = definition.configuration;
  if (assigned.station.equipmentVersion === "dual" && running.station.equipmentVersion === "single") {
    return nextSetupEdit(running, draft, draftDirty, [{
      id: "station.equipmentVersion", text: `${station} → Equipment Version: chọn Dual Equipment.`,
      write: c => { c.station.equipmentVersion = "dual"; },
    }], config => {
      const changed = reduceDvor220Command(state, { type: "replace-draft", configuration: config });
      return changed.ok && reduceDvor220Command(changed.state, { type: "apply-draft" }).ok;
    }, "Reset Draft");
  }
  const main = definition.runtime.mainTransmitterId;
  for (const id of DVOR220_TRANSMITTER_IDS) {
    if (id !== main && (assigned.station.equipmentVersion !== "dual" || assigned.station.standbyMode !== "hot")) continue;
    const tx = state.transmitters[id];
    const path = `Tools → Power and RF Control → ${id.toUpperCase()}`;
    if (!tx.powerOn) return { id: `${id}.dc`, text: `${path} DC power: bật ON.` };
    const off = DVOR220_RF_OUTPUT_IDS.find(output => !tx.rfOutputs[output]);
    if (off) return { id: `${id}.rf.${off}`, text: `${path} ${off.toUpperCase()}: bật ON.` };
  }
  if (!snapshot.activeTransmitterId) {
    return { id: "no-route", text: "Không còn TX trên đường Antenna. Tools → System Reset sẽ khởi động lại bài từ đầu." };
  }
  if (snapshot.activeTransmitterId !== main) {
    return { id: "changeover", text: `Tools → Change Over: chuyển đường Antenna về ${main.toUpperCase()}.` };
  }
  // Native reducers clone the input. Rehearse Apply and Auto on these isolated
  // copies only; the solved flag above always comes from the live evaluation.
  function verified(config: Dvor220Configuration) {
    const edited = reduceDvor220Command(state, { type: "replace-draft", configuration: config });
    if (!edited.ok) return false;
    const applied = reduceDvor220Command(edited.state, { type: "apply-draft" });
    if (!applied.ok) return false;
    const settled = advanceDvor220Time(applied.state, 1500);
    const ready = settled.keylock === "MAINT" ? reduceDvor220Command(settled, { type: "set-keylock", mode: "LOCAL" }).state : settled;
    const auto = reduceDvor220Command(ready, { type: "set-monitor-bypass", bypass: false });
    return auto.ok && evaluateDvor220Scenario(auto.state).solved;
  }
  // Power changes can leave full but stale buffers; do not recommend editing
  // unrelated settings while the current signal is already recovering.
  if (verified(running)) return wait;
  const step = nextSetupEdit(running, draft, draftDirty, setupEdits(state, assigned), verified, "Reset Draft");
  if (step) return step;
  return { id: "blocked", text: `Báo giảng viên: ${pending[0]?.detail ?? result.blockers[0]} Chưa xác minh được cách sửa qua PMDT.` };
}
