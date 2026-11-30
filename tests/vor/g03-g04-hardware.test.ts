import { describe, expect, it } from "vitest";
import { createVorPmdtStore } from "@/stores/vor-pmdt-store";
import { createDefaultDvor1150aScenarioDefinition } from "@/lib/dvor1150a/scenario";
import { dvorLcuScreens, projectDvorHardware } from "@/lib/dvor1150a/hardware";

function station() {
  const store = createVorPmdtStore();
  store.getState().login("SEC3", "THREE");
  store.getState().lcuCommand("local");
  return store;
}

describe("G03 physical LCU on the native PMDT store", () => {
  it("restores the original settings and routes at the end of LCU RESET, without changing the backup", () => {
    const store = createVorPmdtStore();
    const original = structuredClone(store.getState().config);
    original.transmitters.tx1.offsets.outputPowerScale = 95;
    store.getState().replaceConfig(original);
    store.getState().login("SEC3", "THREE");
    store.getState().lcuCommand("local");
    store.getState().setConfigValue("transmitters.tx2.onAir", true);
    store.getState().setConfigValue("transmitters.tx1.offsets.outputPowerScale", 88);
    expect(store.getState().applyConfigChanges()).toBe(true);
    expect(store.getState().backupConfig()).toBe(true);
    const backup = store.getState().configurationBackup;
    store.getState().setConfigValue("transmitters.tx1.offsets.outputPowerScale", 85);
    expect(store.getState().lcuCommand("reset")).toBe(true);
    store.getState().advanceMonitorTime(1.49);
    expect(store.getState().derived.voting.activeTransmitter).toBe("tx2");
    expect(projectDvorHardware(store.getState()).maintenance).toBe(false);
    store.getState().advanceMonitorTime(0.01);
    expect(store.getState().lcu.initialization).toBeNull();
    expect(store.getState().derived.voting.activeTransmitter).toBe("tx1");
    expect(store.getState().config.transmitters).toEqual(original.transmitters);
    expect(store.getState().configDraft).toEqual(store.getState().config);
    expect(store.getState().configurationBackup).toBe(backup);
    expect(projectDvorHardware(store.getState()).maintenance).toBe(false);
  });

  it("gates RF commands on Local, not PMDT authentication, and keeps Main distinct from Antenna", () => {
    const store = createVorPmdtStore();
    expect(store.getState().lcuCommand("antenna", "tx2")).toBe(false);
    expect(store.getState().lcuCommand("local")).toBe(true);
    expect(store.getState().securityLevel).toBe(0);
    expect(store.getState().lcuCommand("antenna", "tx2")).toBe(true);
    expect(store.getState().derived.mainTransmitter).toBe("tx1");
    expect(store.getState().derived.voting.activeTransmitter).toBe("tx2");
    expect(store.getState().data.rmsMonitorTransmitterStatus).toMatchObject({ mainSelect: 1, antennaSelect: 2 });
    expect(store.getState().lcuCommand("main", "tx2")).toBe(true);
    expect(store.getState().derived.mainTransmitter).toBe("tx2");
    expect(store.getState().lcuCommand("off", "tx2")).toBe(true);
    expect(store.getState().derived.mainTransmitter).toBe("tx2");
    expect(store.getState().lcu.relayRoutes.tx2).toBe("antenna");
    expect(store.getState().data.rmsMonitorTransmitterStatus.antennaSelect).toBe(2);
    expect(store.getState().lcuCommand("load", "tx2")).toBe(true);
    expect(store.getState().config.transmitters.tx2.load).toBe(true);
    expect(store.getState().lcuCommand("off", "tx2")).toBe(true);
    expect(store.getState().lcu.relayRoutes.tx2).toBe("load");
  });

  it("mirrors PMDT routing, preserves drafts and backup, and clears bypass when leaving Local", () => {
    const store = station();
    store.getState().backupConfig();
    const backup = store.getState().configurationBackup;
    store.getState().setConfigValue("transmitters.tx1.nominal.outputPower", 80);
    store.getState().setTransmitterMode("tx2", "main");
    expect(store.getState().lcu.relayRoutes).toEqual({ tx1: "load", tx2: "antenna" });
    store.getState().lcuCommand("bypass");
    expect(store.getState().config.simulation.integralMonitorBypass).toBe(true);
    expect(store.getState().configDraft.transmitters.tx1.nominal.outputPower).toBe(80);
    store.getState().lcuCommand("local");
    expect(store.getState().config.simulation).toMatchObject({ local: false, integralMonitorBypass: false });
    expect(store.getState().configurationBackup).toBe(backup);
    expect(store.getState().configDirty).toBe(true);
  });

  it("resets processors in 1.5 s without interrupting healthy RF or replacing original calibration or backup", () => {
    const store = station();
    store.getState().setConfigValue("transmitters.tx1.nominal.outputPower", 80);
    store.getState().applyConfigChanges();
    store.getState().backupConfig();
    const backup = store.getState().configurationBackup;
    store.getState().setConfigValue("transmitters.tx1.nominal.outputPower", 90);
    store.getState().lcuCommand("bypass");
    store.getState().lcuCommand("lamp-test");
    expect(store.getState().lcuCommand("reset")).toBe(true);
    expect(store.getState().config.transmitters.tx1.nominal.outputPower).toBe(80);
    expect(store.getState().configDraft.transmitters.tx1.nominal.outputPower).toBe(80);
    expect(store.getState().configurationBackup).toBe(backup);
    expect(store.getState().lcu.lampTest).toBe(false);
    expect(store.getState().config.simulation).toMatchObject({ local: false, integralMonitorBypass: false });
    expect(store.getState().securityLevel).toBe(0);
    expect(store.getState().protectionState).toMatchObject({ phase: "monitoring", remaining: 0 });
    expect(store.getState().lcu.initialization?.remaining).toBe(1.5);
    expect(store.getState().derived.voting.activeTransmitter).toBe("tx1");
    store.getState().advanceMonitorTime(1.5);
    expect(store.getState().derived.voting.activeTransmitter).toBe("tx1");
    expect(store.getState().config.transmitters.tx1.nominal.outputPower).toBe(store.getState().originalConfig.transmitters.tx1.nominal.outputPower);
    expect(store.getState().lcu.initialization).toBeNull();
    expect(store.getState().lastCommand).toBe("LCU/RMS/MON initialization complete");
    store.getState().login("SEC3", "THREE");
    store.getState().lcuCommand("local");
    store.getState().setConfigValue("station.standbyMode", "Hot Standby");
    store.getState().applyConfigChanges();
    store.getState().lcuCommand("reset");
    store.getState().advanceMonitorTime(25);
    expect(store.getState().config.transmitters.tx2.load).toBe(false);
    expect(store.getState().lastCommand).toBe("LCU/RMS/MON initialization complete");
  });

  it("starts the original transmitter after temporary operator OFF", () => {
    const store = createVorPmdtStore();
    store.getState().lcuCommand("local");
    store.getState().lcuCommand("off", "tx1");
    expect(store.getState().derived.voting.activeTransmitter).toBeNull();
    expect(store.getState().lcuCommand("reset")).toBe(true);
    store.getState().advanceMonitorTime(1.5);
    expect(store.getState().derived.voting.activeTransmitter).toBe("tx1");
    expect(projectDvorHardware(store.getState()).maintenance).toBe(false);
  });

  it.each(["LCU", "PMDT"] as const)("cancels a pending startup via %s OFF without ending LCU initialization", source => {
    const store = station();
    expect(store.getState().lcuCommand("off", "tx1")).toBe(true);
    expect(store.getState().lcuCommand("reset")).toBe(true);
    expect(store.getState().lcuCommand("local")).toBe(true);
    if (source === "PMDT") expect(store.getState().login("SEC3", "THREE")).toBe(true);
    const off = source === "LCU" ? store.getState().lcuCommand("off", "tx2")
      : store.getState().setTransmitterMode("tx2", "off");
    expect(off).toBe(true);
    expect(store.getState().lcu.initialization?.remaining).toBe(1.5);
    expect(store.getState().lcuCommand("antenna", "tx1")).toBe(false);
    store.getState().advanceMonitorTime(1.5);
    expect(store.getState().derived.voting.activeTransmitter).toBeNull();
    expect(store.getState().lcuCommand("antenna", "tx1")).toBe(true);
  });

  it("leaves explicitly OFF scenario transmitters OFF after RESET", () => {
    const store = createVorPmdtStore();
    const scenario = createDefaultDvor1150aScenarioDefinition();
    scenario.startPolicy.startLocal = true;
    expect(store.getState().startReviewScenario(scenario)).toBe(true);
    expect(store.getState().lcuCommand("off", "tx1")).toBe(true);
    expect(store.getState().lcuCommand("off", "tx2")).toBe(true);
    expect(store.getState().lcuCommand("reset")).toBe(true);
    store.getState().advanceMonitorTime(1.5);
    expect(store.getState().derived.voting.activeTransmitter).toBeNull();
    expect(store.getState().config.transmitters.tx1.onAir).toBe(false);
    expect(store.getState().scenario.active).toBe(true);
  });

  it("does not switch a configured faulty antenna route to a healthy standby on RESET", () => {
    const store = createVorPmdtStore();
    const config = structuredClone(store.getState().config);
    config.transmitters.tx1.faults.disabled = true;
    store.getState().replaceConfig(config);
    expect(store.getState().lcuCommand("reset")).toBe(true);
    store.getState().advanceMonitorTime(1.5);
    expect(store.getState().config.transmitters.tx1).toMatchObject({ onAir: true, faults: { disabled: true } });
    expect(store.getState().derived.voting.activeTransmitter).toBeNull();
    expect(projectDvorHardware(store.getState()).maintenance).toBe(true);
  });

  it("does not let RESET shorten an active RF protection inhibit", () => {
    const store = station();
    store.getState().setConfigValue("monitor.calibration.mon1.hz30ModulationScale", 70);
    store.getState().setConfigValue("monitor.calibration.mon2.hz30ModulationScale", 70);
    store.getState().applyConfigChanges();
    store.getState().advanceMonitorTime(5);
    const protection = store.getState().protectionState;
    expect(protection).toMatchObject({ phase: "cold-transfer", remaining: 20 });
    expect(store.getState().lcuCommand("reset")).toBe(false);
    expect(store.getState().protectionState).toEqual(protection);
    expect(projectDvorHardware(store.getState()).maintenance).toBe(true);
  });

  it("keeps a qualified real monitor alarm visible throughout processor RESET", () => {
    const store = station();
    const original = structuredClone(store.getState().config);
    original.monitor.calibration.mon1.hz30ModulationScale = 70;
    store.getState().replaceConfig(original);
    store.getState().advanceMonitorTime(5);
    expect(projectDvorHardware(store.getState()).alarms).toContain("mon1:hz30Modulation");
    expect(store.getState().lcuCommand("reset")).toBe(true);
    expect(projectDvorHardware(store.getState()).alarms).toContain("mon1:hz30Modulation");
    store.getState().advanceMonitorTime(1.5);
    expect(projectDvorHardware(store.getState()).alarms).toContain("mon1:hz30Modulation");
  });

  it.each([false, true])("trips at the original protection deadline with repeated RESET=%s", repeatReset => {
    const store = station();
    const original = structuredClone(store.getState().config);
    original.monitor.calibration.mon1.hz30ModulationScale = 70;
    original.monitor.calibration.mon2.hz30ModulationScale = 70;
    store.getState().replaceConfig(original);
    expect(store.getState().config.station.standbyMode).toBe("Cold Standby");
    store.getState().advanceMonitorTime(repeatReset ? 3.4 : 4.9);
    if (repeatReset) {
      expect(store.getState().lcuCommand("reset")).toBe(true);
      store.getState().advanceMonitorTime(1.5);
    }
    expect(store.getState().lcuCommand("reset")).toBe(true);
    expect(store.getState().derived.voting.activeTransmitter).toBe("tx1");
    store.getState().advanceMonitorTime(0.1);
    expect(store.getState().derived.voting.activeTransmitter).toBeNull();
    expect(store.getState().protectionState).toMatchObject({ phase: "cold-transfer", remaining: 20, target: "tx2" });
    expect(store.getState().lcuCommand("reset")).toBe(false);
    store.getState().advanceMonitorTime(1.5);
    expect(store.getState().protectionState.remaining).toBeCloseTo(18.5);
  });

  it("does not reroute a hot-standby transfer when RESET completes", () => {
    const store = station();
    store.getState().setConfigValue("station.standbyMode", "Hot Standby");
    store.getState().setConfigValue("transmitters.tx2.load", true);
    store.getState().setConfigValue("monitor.votingLogic", "OR");
    store.getState().setConfigValue("transmitters.tx1.offsets.referenceModulationScale", 50);
    expect(store.getState().applyConfigChanges()).toBe(true);
    expect(store.getState().config.transmitters.tx2.load).toBe(true);
    store.getState().advanceMonitorTime(4.9);
    expect(store.getState().lcuCommand("reset")).toBe(true);
    store.getState().advanceMonitorTime(0.1);
    expect(store.getState().derived.voting.activeTransmitter).toBe("tx2");
    expect(store.getState().protectionState.phase).toBe("monitoring");
    store.getState().advanceMonitorTime(1.4);
    expect(store.getState().derived.voting.activeTransmitter).toBe("tx2");
    expect(store.getState().derived.mainTransmitter).toBe("tx1");
    expect(store.getState().lcu.initialization).toBeNull();
  });

  it("returns a healthy temporary TX2 transfer and TX1 load to original routing", () => {
    const store = station();
    store.getState().lcuCommand("antenna", "tx2");
    store.getState().lcuCommand("load", "tx1");
    expect(store.getState().lcuCommand("reset")).toBe(true);
    store.getState().advanceMonitorTime(1.5);
    const state = store.getState();
    expect(state.derived.voting.activeTransmitter).toBe("tx1");
    expect(state.derived.mainTransmitter).toBe("tx1");
    expect(state.derived.effectiveTransmitters.tx1.load).toBe(false);
  });

  it("does not re-energize the failed original TX after protection already transferred", () => {
    const store = station();
    const original = structuredClone(store.getState().config);
    original.station.standbyMode = "Hot Standby";
    original.monitor.votingLogic = "OR";
    original.transmitters.tx1.offsets.referenceModulationScale = 50;
    original.transmitters.tx2.load = true;
    store.getState().replaceConfig(original);
    store.getState().advanceMonitorTime(5);
    expect(store.getState().derived.voting.activeTransmitter).toBe("tx2");
    expect(store.getState().protectionState.phase).toBe("monitoring");
    expect(store.getState().lcuCommand("reset")).toBe(true);
    store.getState().advanceMonitorTime(1.5);
    expect(store.getState().derived.voting.activeTransmitter).toBe("tx2");
    expect(store.getState().derived.effectiveTransmitters.tx1.load).toBe(false);
  });

  it("rejects absent/disabled targets, power loss and protected RF starts", () => {
    const store = station();
    expect(store.getState().lcuCommand("main")).toBe(false);
    store.getState().setConfigValue("station.transmitterConfig", "Single Transmitter");
    store.getState().applyConfigChanges();
    expect(store.getState().lcuCommand("antenna", "tx2")).toBe(false);
    store.getState().setConfigValue("transmitters.tx1.faults.disabled", true);
    store.getState().applyConfigChanges();
    expect(store.getState().lcuCommand("main", "tx1")).toBe(false);
    store.getState().setOverride("rmsVoltageData.1.volts", 0);
    expect(store.getState().lcuCommand("local")).toBe(false);
    const normal = station();
    normal.getState().lcuCommand("reset");
    normal.getState().lcuCommand("local");
    expect(normal.getState().lcuCommand("antenna", "tx2")).toBe(false);
  });

  it("honors interlocked-off for both physical and PMDT commands without changing relays or auto-restarting", () => {
    const store = station();
    const routes = store.getState().lcu.relayRoutes;
    store.getState().setLcuInterlockedOff(true);
    expect(store.getState().lcu.relayRoutes).toEqual(routes);
    expect(store.getState().lcuCommand("antenna", "tx1")).toBe(false);
    expect(store.getState().setTransmitterMode("tx1", "main")).toBe(false);
    store.getState().advanceMonitorTime(1000);
    expect(store.getState().derived.voting.activeTransmitter).toBeNull();
    store.getState().setLcuInterlockedOff(false);
    expect(store.getState().lcuCommand("main", "tx1")).toBe(true);
  });

  it("qualifies each monitor independently under AND and Bypass, and silences only existing alarm conditions", () => {
    const store = station();
    store.getState().lcuCommand("bypass");
    store.getState().setConfigValue("monitor.calibration.mon1.hz30ModulationScale", 70);
    store.getState().applyConfigChanges();
    expect(projectDvorHardware(store.getState()).monitors[0].primary).toBe(true);
    expect(projectDvorHardware(store.getState()).monitors[0].qualifiedPrimary).toBe(false);
    store.getState().advanceMonitorTime(5);
    expect(projectDvorHardware(store.getState()).monitors[0].qualifiedPrimary).toBe(true);
    expect(projectDvorHardware(store.getState()).monitors[1].qualifiedPrimary).toBe(false);
    store.getState().lcuCommand("local");
    store.getState().lcuCommand("silence");
    expect(projectDvorHardware(store.getState()).audible).toBe(false);
    store.getState().setOverride("rmsStatus.rcsuCommunicationError", true);
    expect(projectDvorHardware(store.getState()).audible).toBe(true);
    store.getState().lcuCommand("silence");
    store.getState().removeOverride("rmsStatus.rcsuCommunicationError");
    store.getState().setOverride("rmsStatus.rcsuCommunicationError", true);
    expect(projectDvorHardware(store.getState()).audible).toBe(true);
  });

  it("does not carry a cleared detector timer into a new fault", () => {
    const store = station();
    store.getState().lcuCommand("bypass");
    store.getState().setConfigValue("monitor.calibration.mon1.hz30ModulationScale", 70);
    store.getState().applyConfigChanges();
    store.getState().advanceMonitorTime(4);
    store.getState().setConfigValue("monitor.calibration.mon1.hz30ModulationScale", 100);
    store.getState().applyConfigChanges();
    expect(store.getState().lcu.alarmElapsed).toEqual({});
    store.getState().setConfigValue("monitor.calibration.mon1.hz30ModulationScale", 70);
    store.getState().applyConfigChanges();
    store.getState().advanceMonitorTime(1);
    expect(projectDvorHardware(store.getState()).monitors[0].qualifiedPrimary).toBe(false);
  });

  it("clamps physical volume, ignores invalid time/volume and records distinct physical actions", () => {
    const store = createVorPmdtStore();
    store.getState().setMode("student");
    store.getState().lcuCommand("local");
    store.getState().lcuCommand("antenna", "tx2");
    expect(store.getState().actionHistory.map(event => event.controlId)).toEqual(["lcu-local", "lcu-antenna-tx2"]);
    store.getState().setLcuVolume(120);
    expect(store.getState().lcu.volume).toBe(100);
    store.getState().setLcuVolume(-2);
    expect(store.getState().lcu.volume).toBe(0);
    const state = store.getState();
    store.getState().setLcuVolume(NaN);
    for (const value of [NaN, Infinity, -1, 0]) store.getState().advanceMonitorTime(value);
    expect(store.getState()).toBe(state);
  });
});

describe("G04 live power and documented LCD readings", () => {
  it("honors the RMS LCU supply status independently of powered monitor cards", () => {
    const store = station();
    store.getState().setOverride("systemPowerStatus.6.tx1", "red");
    expect(projectDvorHardware(store.getState())).toMatchObject({ logicPower: true, lcuPower: false, audible: false });
    expect(projectDvorHardware(store.getState()).monitors[0].enabled).toBe(true);
    expect(store.getState().lcuCommand("antenna", "tx2")).toBe(false);
  });

  it("derives AC/battery/charge states, including the documented >1.5 A fast-charge boundary", () => {
    const store = createVorPmdtStore();
    expect(projectDvorHardware(store.getState()).supplies[0]).toMatchObject({ ac: true, dc: true, onBattery: false, batteryFault: false });
    store.getState().setOverride("rmsCurrentData.6.amps", 1.5);
    expect(projectDvorHardware(store.getState()).supplies[0]).toMatchObject({ fastCharge: false, trickleCharge: true });
    store.getState().setOverride("rmsCurrentData.6.amps", 1.51);
    expect(projectDvorHardware(store.getState()).supplies[0]).toMatchObject({ fastCharge: true, trickleCharge: false });
    store.getState().setOverride("rmsVoltageData.9.volts", 0);
    expect(projectDvorHardware(store.getState()).supplies[0]).toMatchObject({ ac: false, onBattery: true, fastCharge: false, trickleCharge: false });
    store.getState().setOverride("rmsVoltageData.15.volts", 0);
    expect(projectDvorHardware(store.getState()).supplies[0].batteryFault).toBe(true);
  });

  it("has all five manual LCD pages with live RMS values and graceful empty/missing readings", () => {
    const store = createVorPmdtStore();
    const pages = dvorLcuScreens(store.getState());
    expect(pages.map(page => page.title)).toEqual(["Integral Monitor 1", "Integral Monitor 2", "RMS/Facilities Power", "VOR Temps", "VOR PA Temps"]);
    expect(pages.map(page => page.rows.length)).toEqual([5, 5, 6, 5, 6]);
    store.getState().setOverride("rmsVoltageData.9.volts", 220);
    expect(dvorLcuScreens(store.getState())[2].rows[0]).toBe("AC Power 220.00");
    const empty = { ...store.getState(), data: { ...store.getState().data, rmsVoltageData: [], rmsCurrentData: [], rmsTemperatureData: [], systemPowerStatus: [], digitalOutputs: [] } };
    expect(dvorLcuScreens(empty)[2].rows[0]).toBe("AC Power —");
    expect(projectDvorHardware(empty).logicPower).toBe(false);
  });
});
