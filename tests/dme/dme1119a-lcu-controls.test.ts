import { describe, expect, it } from "vitest";
import { applyDme1119aScenarioFaults, DME1119A_BUILT_IN_SCENARIOS, recomputeDmeDerivedData } from "@/lib/dme1119a";
import { dmeLcuRoute } from "@/lib/dme1119a/lcu-controls";
import { dmeLcuAlarmKeys, dmeLcuScreen } from "@/lib/dme1119a/lcu-display";
import { createDmePmdtStore } from "@/stores/dme-pmdt-store";

function txStatus(store: ReturnType<typeof createDmePmdtStore>) {
  const { mainSelect, antennaSelect, transmitterOn } = store.getState().data.monitorTransmitterStatus;
  return { mainSelect, antennaSelect, transmitterOn };
}

const tx1LowPower = {
  id: "lcu-power-loss",
  kind: "tx-power-loss",
  transmitter: "tx1",
  lossDb: 30,
} as const;

function injectLowPower(store: ReturnType<typeof createDmePmdtStore>) {
  const { data, configDraft } = store.getState();
  store.setState({
    data: applyDme1119aScenarioFaults(data, [tx1LowPower]),
    configDraft: applyDme1119aScenarioFaults(configDraft, [tx1LowPower]),
  });
}

const identLoss = { id: "lcu-ident-loss", kind: "ident-signal", state: "missing" } as const;

function prepareIdentProtection(restart = false) {
  const store = createDmePmdtStore();
  expect(store.getState().login("SEC3", "THREE")).toBe(true);
  expect(store.getState().lcuCommand("local")).toBe(true);
  store.getState().setParameterValue("txConfigNominal.ident.shutdownOnLoss", true);
  if (restart) store.getState().setParameterValue("txConfigNominal.ident.restartWhenSignalResumes", true);
  expect(store.getState().applyConfigChanges()).toBe(true);
  return store;
}

function setIdentLoss(store: ReturnType<typeof createDmePmdtStore>, missing: boolean) {
  const { data, configDraft } = store.getState();
  const faults = missing ? [identLoss] : [];
  store.setState({
    data: applyDme1119aScenarioFaults(data, faults),
    configDraft: applyDme1119aScenarioFaults(configDraft, faults),
  });
}

describe("DME 1119A physical LCU controls", () => {
  it("computes route writes without mutating the live data or targeting the other TX on LOAD and OFF", () => {
    const { data } = createDmePmdtStore().getState();
    const before = structuredClone(data);
    expect(dmeLcuRoute(data, "antenna", 2)).toEqual({ route: { antennaSelect: 2, transmitterOn: { tx1: true, tx2: true } } });
    expect(dmeLcuRoute(data, "load", 1)).toEqual({ route: { antennaSelect: 2, transmitterOn: { tx1: true } } });
    expect(dmeLcuRoute(data, "off", 1)).toEqual({ route: { transmitterOn: { tx1: false } } });
    expect(data).toEqual(before);
  });

  it("locks routing and bypass in Remote, but never requires or grants PMDT login for the physical Local switch", () => {
    const store = createDmePmdtStore();
    store.getState().setMode("student");
    const original = store.getState().data;
    expect(store.getState().lcuCommand("antenna", 2)).toBe(false);
    expect(store.getState().lcuCommand("integral-bypass")).toBe(false);
    expect(store.getState().data).toBe(original);
    expect(store.getState().actionHistory.at(-1)).toMatchObject({ accepted: false, reason: expect.stringMatching(/Local/) });
    expect(store.getState().commandActivityLogs[0].command).toMatch(/rejected/i);

    expect(store.getState().lcuCommand("local")).toBe(true);
    expect(store.getState()).toMatchObject({ securityLevel: 0, loginDialogOpen: true, authenticatedUserId: null });
    expect(store.getState().data).toMatchObject({ local: true, rmsStatus: { localControlMode: true, logonLevel: 0 } });
    expect(store.getState().setLocalMode(false)).toBe(false);
    expect(store.getState().setTransmitterMode("tx2", "antenna")).toBe(false);
    expect(store.getState().setMonitorBypass("integral", true)).toBe(false);
    expect(store.getState().lcuCommand("integral-bypass")).toBe(true);
    expect(store.getState().data.monitors).toMatchObject({ integral: { bypass: true }, standby: { bypass: false } });
    expect(store.getState().lcuCommand("standby-bypass")).toBe(true);
    expect(store.getState().data.monitors.standby.bypass).toBe(true);
    expect(store.getState().lcuCommand("integral-bypass")).toBe(true);
    expect(store.getState().data.monitors).toMatchObject({ integral: { bypass: false }, standby: { bypass: true } });
  });

  it.each([899_999, 900_000, 1_200_000])("checks Remote PMDT expiry synchronously before physical Local after %i ms without ticks", (idleMs) => {
    let ms = Date.parse("2026-11-30T08:00:00Z");
    const store = createDmePmdtStore({ now: () => new Date(ms) });
    expect(store.getState().login("SEC3", "THREE")).toBe(true);
    const lastActivityAt = store.getState().lastActivityAt;

    ms += idleMs;
    expect(store.getState().lcuCommand("local")).toBe(true);
    const expired = idleMs >= 900_000;
    expect(store.getState()).toMatchObject({
      authenticatedUserId: expired ? null : "SEC3", securityLevel: expired ? 0 : 3,
      lastActivityAt: expired ? null : lastActivityAt, loginDialogOpen: expired,
      data: { local: true, rmsStatus: { localControlMode: true, logonLevel: expired ? 0 : 3 } },
    });
    // Later inactivity checks still do not apply to time spent in physical Local.
    ms += 1_200_000;
    store.getState().checkActivity();
    expect(store.getState().loginDialogOpen).toBe(expired);
    expect(store.getState().setTransmitterMode("tx2", "antenna")).toBe(!expired);
    expect(store.getState().lcuCommand("antenna", 2)).toBe(true);
  });

  it("keeps the Main role separate from the antenna relay and powers hot standby on Main/Ant commands", () => {
    const store = createDmePmdtStore();
    store.getState().setMode("student");
    expect(store.getState().lcuCommand("local")).toBe(true);
    expect(store.getState().lcuCommand("off", 1)).toBe(true);
    expect(txStatus(store)).toEqual({ mainSelect: 1, antennaSelect: 1, transmitterOn: { tx1: false, tx2: true } });
    expect(store.getState().data.integralData.find((row) => row.label === "Tx Power")?.mon1Value).toBe("0");

    expect(store.getState().lcuCommand("antenna", 2)).toBe(true);
    expect(txStatus(store)).toEqual({ mainSelect: 1, antennaSelect: 2, transmitterOn: { tx1: true, tx2: true } });
    expect(store.getState().actionHistory.at(-1)).toMatchObject({
      accepted: true,
      before: { activeTransmitter: "TX1", antennaTransmitter: "TX1" },
      after: { activeTransmitter: "TX1", antennaTransmitter: "TX2" },
    });
    expect(store.getState().data.transmitters).toMatchObject({ tx1: { main: "green", load: "green" }, tx2: { antenna: "green" } });
    expect(store.getState().lcuCommand("main", 2)).toBe(true);
    expect(txStatus(store)).toEqual({ mainSelect: 2, antennaSelect: 2, transmitterOn: { tx1: true, tx2: true } });
  });

  it("LOAD powers only the requested transmitter and does not undo the other transmitter's OFF", () => {
    const store = createDmePmdtStore();
    expect(store.getState().lcuCommand("local")).toBe(true);
    expect(store.getState().lcuCommand("off", 1)).toBe(true);
    expect(store.getState().lcuCommand("off", 2)).toBe(true);
    expect(store.getState().lcuCommand("load", 1)).toBe(true);
    expect(txStatus(store)).toEqual({ mainSelect: 1, antennaSelect: 2, transmitterOn: { tx1: true, tx2: false } });
    expect(store.getState().lcuCommand("off", 2)).toBe(true);
    expect(txStatus(store).antennaSelect).toBe(2);
  });

  it("does not label a manual relay move or OFF while alarmed as automatic protection", () => {
    const store = createDmePmdtStore();
    expect(store.getState().lcuCommand("local")).toBe(true);
    injectLowPower(store);
    expect(store.getState().data.monitors.integral.priAlarm).toBe(true);
    expect(store.getState().lcuCommand("antenna", 2)).toBe(true);
    expect(store.getState().data.monitors.standby.priAlarm).toBe(true);
    expect(store.getState().lcuCommand("off", 2)).toBe(true);
    expect(store.getState().lcuCommand("off", 1)).toBe(true);
    expect(store.getState().data.maintenanceLogs.some((entry) => entry.alert.startsWith("Automatic"))).toBe(false);
    expect(store.getState().data.alarmLogs).not.toHaveLength(0);
  });

  it("rejects missing targets and energizing under interlock, and allows OFF without moving a relay", () => {
    const store = createDmePmdtStore();
    expect(store.getState().lcuCommand("local")).toBe(true);
    const data = structuredClone(store.getState().data);
    data.rmsStatus.interlocked = true;
    store.setState({ data });
    expect(store.getState().lcuCommand("off")).toBe(false);
    expect(store.getState().lcuCommand("main", 2)).toBe(false);
    expect(store.getState().lcuCommand("antenna", 2)).toBe(false);
    expect(store.getState().lcuCommand("load", 1)).toBe(false);
    expect(store.getState().data).toBe(data);
    expect(store.getState().lcuCommand("off", 1)).toBe(true);
    expect(txStatus(store)).toEqual({ mainSelect: 1, antennaSelect: 1, transmitterOn: { tx1: false, tx2: true } });
    expect(store.getState().data.rmsStatus.interlocked).toBe(true);
  });

  it.each(["single", "cold"] as const)("does not enable a second powered TX for a %s station", (kind) => {
    const store = createDmePmdtStore();
    const data = structuredClone(store.getState().data);
    if (kind === "single") data.rmsConfigStation.transmitterConfig = "Single Transmitter";
    else data.rmsConfigStation.hotStandby = false;
    store.setState({ data: recomputeDmeDerivedData(data) });
    expect(store.getState().lcuCommand("local")).toBe(true);
    expect(store.getState().lcuCommand("load", 1)).toBe(false);
    expect(store.getState().lcuCommand("standby-bypass")).toBe(false);
    expect(store.getState().lcuCommand("main", 2)).toBe(kind === "cold");
    expect(txStatus(store)).toEqual(kind === "single"
      ? { mainSelect: 1, antennaSelect: 1, transmitterOn: { tx1: true, tx2: false } }
      : { mainSelect: 2, antennaSelect: 2, transmitterOn: { tx1: false, tx2: true } });
  });

  it("clears bypass on physical Remote release, runs normal auto-transfer, and preserves unrelated draft edits", () => {
    const store = createDmePmdtStore();
    expect(store.getState().login("SEC3", "THREE")).toBe(true);
    expect(store.getState().lcuCommand("local")).toBe(true);
    expect(store.getState().lcuCommand("integral-bypass")).toBe(true);
    expect(store.getState().lcuCommand("standby-bypass")).toBe(true);
    const draftPower = -2;
    store.getState().setParameterValue("txConfigNominal.rtcParameters.powerOutput", draftPower);
    injectLowPower(store);
    expect(store.getState().lcuCommand("local")).toBe(true);
    const state = store.getState();
    expect(state.data.local).toBe(false);
    expect(state.data.monitors).toMatchObject({ integral: { bypass: false }, standby: { bypass: false } });
    expect(txStatus(store)).toEqual({ mainSelect: 1, antennaSelect: 2, transmitterOn: { tx1: false, tx2: true } });
    expect(state.configDraft.monitorTransmitterStatus).toEqual(state.data.monitorTransmitterStatus);
    expect(state.configDraft.txConfigNominal.rtcParameters.powerOutput).toBe(draftPower);
    expect(state.configDirty).toBe(true);
    expect(state.actionHistory.at(-1)).toMatchObject({ actor: "system", controlId: "automatic-monitor-transfer", accepted: true });
    expect(state.data.maintenanceLogs).toContainEqual(expect.objectContaining({ alert: "Automatic Transfer to TX2" }));
  });

  it("changes panel settings independently of the equipment and bounds volume", () => {
    const store = createDmePmdtStore();
    const data = store.getState().data;
    store.getState().setLcuPage(3);
    store.getState().setLcuLampTest(true);
    store.getState().setLcuVolume(-5);
    expect(store.getState()).toMatchObject({ lcuPage: 3, lcuLampTest: true, lcuVolume: 0 });
    store.getState().setLcuVolume(105);
    store.getState().setLcuVolume(Number.NaN);
    store.getState().setLcuLampTest(false);
    expect(store.getState()).toMatchObject({ lcuPage: 3, lcuLampTest: false, lcuVolume: 100 });
    expect(store.getState().data).toBe(data);
    expect(store.getState().commandActivityLogs).toEqual([]);
  });

  it("wraps pages using the installed monitor count and refuses panel commands while unpowered", () => {
    const store = createDmePmdtStore();
    const data = structuredClone(store.getState().data);
    data.rmsConfigStation.monitorConfig = "Single Monitor";
    store.setState({ data });
    store.getState().setLcuPage(-1);
    expect(store.getState().lcuPage).toBe(dmeLcuScreen(data, 0).count - 1);
    expect(dmeLcuScreen(data, store.getState().lcuPage).title).toBe("Triggers");
    store.getState().setLcuPage(3);
    expect(store.getState().lcuPage).toBe(0);

    store.setState({ data: { ...data, connected: false } });
    const volume = store.getState().lcuVolume;
    store.getState().setLcuLampTest(true);
    store.getState().setLcuVolume(0);
    store.getState().setLcuPage(2);
    expect(store.getState()).toMatchObject({ lcuPage: 0, lcuLampTest: false, lcuVolume: volume });
    expect(store.getState().lcuCommand("local")).toBe(false);
    expect(store.getState().lcuCommand("silence")).toBe(false);
    expect(store.getState().lcuCommand("reset")).toBe(false);
  });

  it("silences only current qualified alarm keys and audibly allows recurrence or a new key", () => {
    let ms = Date.parse("2026-11-30T08:00:00Z");
    const store = createDmePmdtStore({ now: () => new Date(ms) });
    const baseline = structuredClone(store.getState().data);
    // A dual-MON low-power vote now transfers before Silence. Use a single
    // monitor alarm under AND to keep a real audible condition on antenna.
    const injectAlarm = () => store.setState({ data: applyDme1119aScenarioFaults(baseline, [{
      id: "local-delay", kind: "monitor-offset", monitor: 1, measurement: "integral", parameter: "Delay Offset", value: 1.2,
    }]) });
    injectAlarm();
    expect(store.getState().data.monitors.integral.priAlarm).toBe(false);
    const currentMonitorKeys = () => store.getState().lcuMonitors.activeAlarmKeys ?? [];
    expect(currentMonitorKeys()).toEqual([]);
    expect(store.getState().lcuCommand("silence")).toBe(true);
    ms += 8_000;
    store.getState().refreshClock();
    const keys = currentMonitorKeys();
    expect(keys.length).toBeGreaterThan(0);
    expect(keys.some((key) => !store.getState().lcuSilencedKeys.includes(key))).toBe(true);

    const { data, lcuMonitors, faultHistory } = store.getState();
    expect(store.getState().lcuCommand("silence")).toBe(true);
    expect(store.getState().lcuSilencedKeys).toEqual(dmeLcuAlarmKeys(data, lcuMonitors));
    expect(store.getState().lcuSilencedKeys).toEqual(expect.arrayContaining(keys));
    expect(store.getState().data).toBe(data);
    expect(store.getState().faultHistory).toBe(faultHistory);
    store.setState({ data: { ...data, rmsStatus: { ...data.rmsStatus, interlocked: true } } });
    expect(dmeLcuAlarmKeys(store.getState().data, store.getState().lcuMonitors)
      .filter((key) => !store.getState().lcuSilencedKeys.includes(key))).toContain("interlockedOff");

    store.setState({ data: structuredClone(baseline) });
    expect(store.getState().lcuSilencedKeys).toEqual([]);
    injectAlarm();
    ms += 8_000;
    store.getState().refreshClock();
    expect(currentMonitorKeys()).toEqual(keys);
    expect(store.getState().lcuSilencedKeys).toEqual([]);
  });

  it("preserves PMDT draft edits if physical ANTENNA triggers Ident Shutdown on Loss", () => {
    const store = createDmePmdtStore();
    expect(store.getState().login("SEC3", "THREE")).toBe(true);
    expect(store.getState().lcuCommand("local")).toBe(true);
    expect(store.getState().lcuCommand("off", 1)).toBe(true);
    store.getState().setParameterValue("txConfigNominal.rtcParameters.powerOutput", -2);
    const { data, configDraft } = store.getState();
    const fault = { id: "lcu-ident-loss", kind: "ident-signal", state: "missing" } as const;
    const missingIdent = (source: typeof data) => {
      const next = applyDme1119aScenarioFaults(source, [fault]);
      next.txConfigNominal.ident.shutdownOnLoss = true;
      next.txConfigNominal.ident.selfKeyOnLoss = false;
      return recomputeDmeDerivedData(next);
    };
    store.setState({ data: missingIdent(data), configDraft: missingIdent(configDraft) });
    expect(store.getState().identShutdownLatched).toBe(false);
    expect(store.getState().lcuCommand("antenna", 2)).toBe(true);
    expect(store.getState().identShutdownLatched).toBe(true);
    expect(txStatus(store)).toEqual({ mainSelect: 1, antennaSelect: 2, transmitterOn: { tx1: true, tx2: false } });
    expect(store.getState().configDraft.txConfigNominal.rtcParameters.powerOutput).toBe(-2);
    expect(store.getState().configDirty).toBe(true);
  });

  it.each([
    ["main", 1, 1, 1, true],
    ["antenna", 1, 1, 1, true],
    ["main", 2, 2, 2, false],
    ["antenna", 2, 1, 2, false],
    ["load", 1, 1, 2, false],
    ["load", 2, 1, 1, true],
  ] as const)("enforces live Ident shutdown on %s TX%i including implicit and LOAD power writes", (command, tx, mainSelect, antennaSelect, tx2On) => {
    const store = prepareIdentProtection();
    setIdentLoss(store, true);
    expect(txStatus(store).transmitterOn).toEqual({ tx1: false, tx2: true });
    // An unapplied Self-Key edit cannot supersede the live protection.
    store.getState().setParameterValue("txConfigNominal.ident.selfKeyOnLoss", true);

    const publishedPower: Array<{ tx1: boolean; tx2: boolean }> = [];
    const unsubscribe = store.subscribe(({ data }) => {
      publishedPower.push({ ...data.monitorTransmitterStatus.transmitterOn });
    });
    expect(store.getState().lcuCommand(command, tx)).toBe(true);
    unsubscribe();
    const state = store.getState();
    expect(txStatus(store)).toEqual({ mainSelect, antennaSelect, transmitterOn: { tx1: false, tx2: tx2On } });
    expect(publishedPower.length).toBeGreaterThan(0);
    expect(publishedPower.every(({ tx1, tx2 }) => !tx1 && tx2 === tx2On)).toBe(true);
    expect(state.configDraft.monitorTransmitterStatus).toEqual(state.data.monitorTransmitterStatus);
    expect(state.data.integralData.find((row) => row.label === "Tx Power")?.mon1Value).toBe("0");
    expect(state.identShutdownLatched).toBe(true);
    expect(state.configDraft.txConfigNominal.ident.selfKeyOnLoss).toBe(true);
  });

  it.each([false, true])("keeps both tripped TXs off through RESET and respects Restart on Signal Resume=%s", (restart) => {
    const store = prepareIdentProtection(restart);
    setIdentLoss(store, true);
    expect(store.getState().lcuCommand("antenna", 2)).toBe(true);
    expect(store.getState().lcuCommand("reset")).toBe(true);
    expect(txStatus(store)).toEqual({ mainSelect: 1, antennaSelect: 2, transmitterOn: { tx1: false, tx2: false } });
    expect(store.getState().data).toMatchObject({ local: false, identMode: "normal", simulationFaults: { identSignal: "missing" } });
    expect(store.getState().identShutdownLatched).toBe(true);

    setIdentLoss(store, false);
    expect(txStatus(store).transmitterOn).toEqual({ tx1: restart, tx2: restart });
    expect(store.getState().identShutdownLatched).toBe(!restart);
    if (!restart) {
      expect(store.getState().lcuCommand("local")).toBe(true);
      expect(store.getState().lcuCommand("antenna", 2)).toBe(true);
      expect(txStatus(store).transmitterOn).toEqual({ tx1: true, tx2: true });
      expect(store.getState().identShutdownLatched).toBe(false);
    }
  });

  it("does not restart a tripped TX explicitly switched OFF during the loss", () => {
    const store = prepareIdentProtection(true);
    setIdentLoss(store, true);
    expect(store.getState().lcuCommand("off", 1)).toBe(true);
    expect(store.getState().lcuCommand("load", 2)).toBe(true);
    expect(store.getState().lcuCommand("reset")).toBe(true);
    expect(store.getState().identShutdownLatched).toBe(true);
    expect(txStatus(store).transmitterOn).toEqual({ tx1: false, tx2: true });

    setIdentLoss(store, false);
    expect(txStatus(store).transmitterOn).toEqual({ tx1: false, tx2: true });
    expect(store.getState().identShutdownLatched).toBe(false);
  });

  it("restores a tripped TX when live Self-Key takes over while the external ident remains missing", () => {
    const store = prepareIdentProtection();
    setIdentLoss(store, true);
    expect(txStatus(store).transmitterOn.tx1).toBe(false);

    store.getState().setParameterValue("txConfigNominal.ident.selfKeyOnLoss", true);
    expect(store.getState().applyConfigChanges()).toBe(true);
    expect(store.getState().data.simulationFaults.identSignal).toBe("missing");
    expect(store.getState().identShutdownLatched).toBe(false);
    expect(txStatus(store).transmitterOn.tx1).toBe(true);
  });

  it("does not let an Ident restart override an active interlock during or after RESET", () => {
    const store = createDmePmdtStore();
    const data = structuredClone(store.getState().data);
    data.txConfigNominal.ident.shutdownOnLoss = true;
    data.txConfigNominal.ident.restartWhenSignalResumes = true;
    const missingIdent = { id: "lcu-restart", kind: "ident-signal", state: "missing" } as const;
    store.setState({ data: applyDme1119aScenarioFaults(data, [missingIdent]) });
    expect(store.getState().identShutdownLatched).toBe(true);

    const recovered = applyDme1119aScenarioFaults(store.getState().data, []);
    recovered.rmsStatus.interlocked = true;
    store.setState({ data: recovered });
    expect(store.getState().lcuCommand("reset")).toBe(true);
    expect(txStatus(store).transmitterOn.tx1).toBe(false);
    expect(store.getState().identShutdownLatched).toBe(true);
    const released = structuredClone(store.getState().data);
    released.rmsStatus.interlocked = false;
    store.setState({ data: released });
    expect(txStatus(store).transmitterOn.tx1).toBe(true);
    expect(store.getState().identShutdownLatched).toBe(false);
  });

  it("returns to power-on controls without resurrecting OFF TXs, clearing protection, or losing edits and history", () => {
    let ms = Date.parse("2026-11-30T08:00:00Z");
    const store = createDmePmdtStore({ now: () => new Date(ms) });
    expect(store.getState().login("SEC3", "THREE")).toBe(true);
    expect(store.getState().lcuCommand("local")).toBe(true);
    expect(store.getState().changePassword("THREE", "changed-in-test", "changed-in-test")).toBe(true);
    expect(store.getState().lcuCommand("integral-bypass")).toBe(true);
    expect(store.getState().lcuCommand("standby-bypass")).toBe(true);
    expect(store.getState().executeRmsCommand("tx-command-ident-off")).toBe(true);
    store.getState().saveCalibrationSnapshot();
    expect(store.getState().startSelfCalibration(1)).toBe(true);
    expect(store.getState().startSpecialTests()).toBe(true);
    expect(store.getState().runDiagnostics("full")).toBe(true);
    store.getState().refreshClock();
    store.getState().setParameterValue("txConfigNominal.rtcParameters.powerOutput", -2);
    store.getState().setLcuPage(4);
    store.getState().setLcuLampTest(true);
    store.getState().setLcuVolume(62);
    injectLowPower(store);
    expect(store.getState().lcuCommand("off", 1)).toBe(true);
    expect(store.getState().lcuCommand("off", 2)).toBe(true);
    const data = structuredClone(store.getState().data);
    data.rmsStatus.interlocked = true;
    store.setState({ data });
    const before = store.getState();

    expect(store.getState().lcuCommand("reset")).toBe(true);
    ms += 120_000;
    store.getState().refreshClock();
    const state = store.getState();
    expect(state).toMatchObject({
      lcuPage: 0, lcuLampTest: false, lcuVolume: 62, lcuSilencedKeys: [],
      diagnosticsRunning: false, diagnosticsMode: null, diagnosticsRunState: null, diagnosticsOutcome: null,
      specialTestRunning: false, specialTestRun: null,
      selfCalibrationRuns: { monitor1: { running: false, elapsedSeconds: 0 }, monitor2: { running: false, elapsedSeconds: 0 } },
      securityLevel: 3, authenticatedUserId: "SEC3", loginDialogOpen: false, configDirty: true,
    });
    expect(state.data.local).toBe(false);
    expect(state.data.rmsStatus).toMatchObject({ interlocked: true, localControlMode: false, logonLevel: 3 });
    expect(state.data.monitors).toMatchObject({ integral: { bypass: false }, standby: { bypass: false } });
    expect(state.data.identMode).toBe("normal");
    expect(txStatus(store).transmitterOn).toEqual({ tx1: false, tx2: false });
    expect(state.data.simulationFaults).toEqual(before.data.simulationFaults);
    expect(state.data.securityAccounts).toEqual(before.data.securityAccounts);
    expect(state.data.monitorCalibrationSettings).toEqual(before.data.monitorCalibrationSettings);
    expect(state.configDraft.txConfigNominal.rtcParameters.powerOutput).toBe(-2);
    expect(state.savedCalibrationSnapshot).toBe(before.savedCalibrationSnapshot);
    expect(state.configurationBackup).toBe(before.configurationBackup);
    expect(state.flashWriteAtMs).toBe(before.flashWriteAtMs);
    expect(state.scenarioDraft).toBe(before.scenarioDraft);
    expect(state.faultHistory).toEqual(expect.arrayContaining(before.faultHistory));
    expect(state.commandActivityLogs).toEqual(expect.arrayContaining(before.commandActivityLogs));
  });

  it("does not undo a scenario's manual recovery sequence or discard the scenario on RESET", () => {
    const scenario = DME1119A_BUILT_IN_SCENARIOS.find((preset) => preset.id === "tx1-low-output")!.create();
    const store = createDmePmdtStore();
    expect(store.getState().startReviewScenario(scenario)).toBe(true);
    if (!store.getState().data.local) expect(store.getState().lcuCommand("local")).toBe(true);
    expect(store.getState().data.monitors.integral.priAlarm).toBe(true);
    expect(store.getState().lcuCommand("local")).toBe(true);
    expect(txStatus(store).antennaSelect).toBe(1);
    const before = store.getState();
    expect(store.getState().lcuCommand("reset")).toBe(true);
    expect(store.getState().scenario).toBe(before.scenario);
    expect(store.getState().scenarioDraft).toBe(before.scenarioDraft);
    expect(store.getState().data.simulationFaults).toEqual(before.data.simulationFaults);
    expect(store.getState().actionHistory.slice(0, -1)).toEqual(before.actionHistory);
    expect(txStatus(store).antennaSelect).toBe(1);
  });

  it("preserves the healthy relay and power state rather than guessing which TX to start on RESET", () => {
    const store = createDmePmdtStore();
    expect(store.getState().lcuCommand("local")).toBe(true);
    expect(store.getState().lcuCommand("antenna", 2)).toBe(true);
    const healthy = txStatus(store);
    expect(store.getState().lcuCommand("reset")).toBe(true);
    expect(txStatus(store)).toEqual(healthy);

    expect(store.getState().lcuCommand("local")).toBe(true);
    expect(store.getState().lcuCommand("off", 1)).toBe(true);
    expect(store.getState().lcuCommand("off", 2)).toBe(true);
    expect(store.getState().lcuCommand("reset")).toBe(true);
    expect(txStatus(store)).toEqual({ mainSelect: 1, antennaSelect: 2, transmitterOn: { tx1: false, tx2: false } });
    expect(store.getState().data.rmsStatus.interlocked).toBe(false);
  });
});
