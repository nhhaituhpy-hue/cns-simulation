import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { PmdtMenuBar } from "@/components/vor/pmdt-menu-bar";
import { RmsStatusLayout } from "@/components/vor/screens/rms-status-layout";
import { createDefaultDvor1150aConfig } from "@/lib/dvor1150a";
import { readDvorTransmitterRfPower } from "@/lib/dvor1150a/engine";
import { LcuPanel } from "@/modules/devices/dvor-1150a/dvor-block-diagram";
import { createVorPmdtStore, useVorPmdtStore } from "@/stores/vor-pmdt-store";

const s = useVorPmdtStore.getState;
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const forward = (id: "tx1" | "tx2") => readDvorTransmitterRfPower(s().derived.effectiveTransmitters[id]).carrier.forward;
afterEach(() => { cleanup(); s().reset(); });

it.each(["Cold Standby", "Hot Standby"] as const)("LCU changeover leaves the alternate OFF in %s; explicit LOAD/OFF never moves the on-air TX", (standbyMode) => {
  const profile = createDefaultDvor1150aConfig();
  profile.station.standbyMode = standbyMode;
  s().replaceConfig(profile);
  render(<LcuPanel />);
  click("LOCAL CONTROL");

  for (const [air, standby] of [[2, 1], [1, 2]] as const) {
    const airId = `tx${air}` as const;
    const standbyId = `tx${standby}` as const;
    click(`ANTENNA ${air}`);
    const rf = forward(airId);
    expect(rf).toBeGreaterThan(0);
    expect(s().derived.voting.activeTransmitter).toBe(airId);
    expect(forward(standbyId)).toBe(0);
    expect(screen.getByRole("button", { name: `OFF ${standby}` }).querySelector("i")).toHaveAttribute("data-lit", "true");
    expect(screen.getByRole("button", { name: `LOAD ${standby}` }).querySelector("i")).toHaveAttribute("data-lit", "false");
    click(`LOAD ${standby}`);
    expect(s().derived.effectiveTransmitters[standbyId]).toMatchObject({ load: true, onAir: false });
    expect(forward(standbyId)).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: `LOAD ${standby}` }).querySelector("i")).toHaveAttribute("data-lit", "true");
    expect(screen.getByRole("button", { name: `OFF ${standby}` }).querySelector("i")).toHaveAttribute("data-lit", "false");
    expect(forward(airId)).toBe(rf);
    expect(s().derived.voting.activeTransmitter).toBe(airId);
    // Reselecting the same antenna is not a changeover.
    click(`ANTENNA ${air}`);
    expect(forward(standbyId)).toBeGreaterThan(0);
    click(`OFF ${standby}`);
    expect(forward(standbyId)).toBe(0);
    expect(forward(airId)).toBe(rf);
    expect(s().derived.voting.activeTransmitter).toBe(airId);
  }
});

it.each(["Cold Standby", "Hot Standby"] as const)("manual all-OFF in %s never reports a monitor shutdown or restarts RF", standbyMode => {
  const profile = createDefaultDvor1150aConfig();
  profile.station.standbyMode = standbyMode;
  profile.station.automaticRestartsEnabled = true;
  s().replaceConfig(profile);
  render(<><LcuPanel /><RmsStatusLayout /></>);
  fireEvent.click(screen.getByRole("tab", { name: "Monitor/Transmitter Status" }));
  click("LOCAL CONTROL");
  click("LOAD 2");
  expect(forward("tx2")).toBeGreaterThan(0);
  click("OFF 2");
  click("OFF 1");
  const expectBothOff = () => {
    expect(s().derived.voting.activeTransmitter).toBeNull();
    expect([forward("tx1"), forward("tx2")]).toEqual([0, 0]);
    for (const n of [1, 2]) {
      expect(screen.getByRole("button", { name: `OFF ${n}` }).querySelector("i")).toHaveAttribute("data-lit", "true");
      expect(screen.getByRole("button", { name: `LOAD ${n}` }).querySelector("i")).toHaveAttribute("data-lit", "false");
    }
    expect(screen.getByLabelText("LCU POWER OK")).toHaveAttribute("data-lit", "true");
    expect(screen.getByLabelText("LCU simulated alarm tone")).toHaveAttribute("data-audible", "false");
    expect(screen.getByLabelText("Monitor Alarm Shutdown: Inactive")).toBeInTheDocument();
    expect(s().derived.monitors.mon1.parameters.rfLevel).toMatchObject({ value: -60, status: "alarm" });
    expect(s().protectionState).toMatchObject({ phase: "monitoring", target: null, restartAttempts: 0 });
  };
  expectBothOff();
  act(() => s().advanceMonitorTime(55));
  expectBothOff();
});

it("RMS reports a real monitor shutdown at the trip, not while its alarm is still qualifying", () => {
  const profile = createDefaultDvor1150aConfig();
  profile.station.standbyMode = "Hot Standby";
  profile.station.automaticRestartsEnabled = true;
  profile.transmitters.tx2.load = true;
  profile.monitor.votingLogic = "OR";
  profile.monitor.calibration.mon1.hz30ModulationScale = 70;
  s().replaceConfig(profile);
  render(<><LcuPanel /><RmsStatusLayout /></>);
  fireEvent.click(screen.getByRole("tab", { name: "Monitor/Transmitter Status" }));
  act(() => s().advanceMonitorTime(5));
  expect(s().derived.voting.activeTransmitter).toBe("tx2");
  expect(screen.getByLabelText("Monitor Alarm Shutdown: Inactive")).toBeInTheDocument();
  act(() => s().advanceMonitorTime(4.9));
  expect(s().derived.voting.activeTransmitter).toBe("tx2");
  expect(screen.getByLabelText("Monitor Alarm Shutdown: Inactive")).toBeInTheDocument();
  act(() => s().advanceMonitorTime(0.1));
  expect([forward("tx1"), forward("tx2")]).toEqual([0, 0]);
  expect(s().protectionState).toMatchObject({ phase: "restart-wait", target: "tx1" });
  expect(screen.getByLabelText("Monitor Alarm Shutdown: Alarm")).toBeInTheDocument();
  act(() => s().advanceMonitorTime(50));
  expect(s().derived.voting.activeTransmitter).toBe("tx1");
  expect(screen.getByLabelText("Monitor Alarm Shutdown: Inactive")).toBeInTheDocument();
});

it.each(["automatic", "LCU", "PMDT", "F7"] as const)("%s: a zero-power restart does not clear RMS Monitor Alarm Shutdown", source => {
  const profile = createDefaultDvor1150aConfig();
  profile.station.standbyMode = "Hot Standby";
  profile.station.automaticRestartsEnabled = true;
  profile.transmitters.tx2.load = true;
  profile.monitor.votingLogic = "OR";
  profile.monitor.calibration.mon1.hz30ModulationScale = 70;
  s().replaceConfig(profile);
  expect(s().login("SEC3", "THREE")).toBe(true);
  render(<><LcuPanel /><RmsStatusLayout /></>);
  fireEvent.click(screen.getByRole("tab", { name: "Monitor/Transmitter Status" }));
  click("LOCAL CONTROL");
  act(() => s().advanceMonitorTime(10));
  expect(s().protectionState).toMatchObject({ phase: "restart-wait", remaining: 50, target: "tx1" });
  act(() => {
    s().setConfigValue("transmitters.tx1.offsets.outputPowerScale", 0);
    expect(s().applyConfigChanges()).toBe(true);
  });
  if (source !== "automatic") click("OFF 1");
  act(() => s().advanceMonitorTime(50));
  if (source === "automatic") expect(s().protectionState.restartAttempts).toBe(1);
  else {
    expect(s().derived.voting.activeTransmitter).toBeNull();
    // Real RF into a dummy load is not restoration of on-air service.
    click("LOAD 2");
    expect(forward("tx2")).toBeGreaterThan(0);
    expect(screen.getByLabelText("Monitor Alarm Shutdown: Alarm")).toBeInTheDocument();
    if (source === "LCU") click("ANTENNA 1");
    if (source === "PMDT") act(() => { expect(s().selectMainTransmitter("tx1")).toBe(true); });
    if (source === "F7") act(() => {
      s().setConfigValue("transmitters.tx1.onAir", true);
      expect(s().applyConfigChanges()).toBe(true);
    });
  }
  expect(s().derived.voting.activeTransmitter).toBe("tx1");
  const { carrier, sidebands } = readDvorTransmitterRfPower(s().derived.effectiveTransmitters.tx1);
  expect([carrier, ...sidebands].every(channel => channel.forward === 0)).toBe(true);
  expect(screen.getByLabelText("Monitor Alarm Shutdown: Alarm")).toBeInTheDocument();
  act(() => {
    s().setConfigValue("transmitters.tx1.offsets.outputPowerScale", 100);
    expect(s().applyConfigChanges()).toBe(true);
  });
  expect(forward("tx1")).toBeGreaterThan(0);
  expect(screen.getByLabelText("Monitor Alarm Shutdown: Inactive")).toBeInTheDocument();
});

it("cancelling a pending cold transfer keeps the inhibit but does not report a shutdown", () => {
  const profile = createDefaultDvor1150aConfig();
  profile.station.standbyMode = "Cold Standby";
  profile.monitor.votingLogic = "OR";
  profile.transmitters.tx1.offsets.referenceModulationScale = 50;
  s().replaceConfig(profile);
  render(<><LcuPanel /><RmsStatusLayout /></>);
  fireEvent.click(screen.getByRole("tab", { name: "Monitor/Transmitter Status" }));
  click("LOCAL CONTROL");
  act(() => s().advanceMonitorTime(5));
  expect(s().protectionState).toMatchObject({ phase: "cold-transfer", target: "tx2" });
  expect(screen.getByLabelText("Monitor Alarm Shutdown: Inactive")).toBeInTheDocument();
  click("OFF 2");
  expect(s().protectionState).toMatchObject({ phase: "lockout", remaining: 20, target: null });
  expect(screen.getByLabelText("Monitor Alarm Shutdown: Inactive")).toBeInTheDocument();
});

it("PMDT Transfer and manual standby LOAD/OFF keep the antenna and Main roles distinct", () => {
  const profile = createDefaultDvor1150aConfig();
  profile.station.standbyMode = "Hot Standby";
  profile.transmitters.tx2.load = true;
  s().replaceConfig(profile);
  s().login("SEC3", "THREE");
  expect(s().lcuCommand("local")).toBe(true);
  render(<PmdtMenuBar />);
  const command = (name: string, txMenu?: string) => {
    click("Transmitters");
    fireEvent.mouseEnter(screen.getByRole("menuitem", { name: "Commands" }));
    if (txMenu) fireEvent.mouseEnter(screen.getByRole("menuitem", { name: txMenu }));
    const menu = within(screen.getByRole("menu", { name: txMenu ?? "Commands" }));
    fireEvent.click(menu.getByRole("menuitem", { name }));
  };
  command("Transfer");
  expect(s().derived.mainTransmitter).toBe("tx1");
  expect(s().derived.voting.activeTransmitter).toBe("tx2");
  expect(forward("tx1")).toBe(0);
  expect(s().config.transmitters.tx1).toMatchObject({ onAir: false, load: false });
  const antennaRf = forward("tx2");
  command("Load", "Transmitter 1");
  expect(forward("tx1")).toBeGreaterThan(0);
  expect(s().derived.effectiveTransmitters.tx1).toMatchObject({ onAir: false, load: true });
  expect(forward("tx2")).toBe(antennaRf);
  command("Off", "Transmitter 1");
  expect(forward("tx1")).toBe(0);
  expect(forward("tx2")).toBe(antennaRf);
  expect(s().derived.voting.activeTransmitter).toBe("tx2");
});

it("F7 turns the former TX OFF and requires an explicit LOAD setting", () => {
  const store = createVorPmdtStore();
  const state = store.getState;
  state().login("SEC3", "THREE");
  state().lcuCommand("local");
  state().setConfigValue("station.standbyMode", "Hot Standby");
  expect(state().applyConfigChanges()).toBe(true);
  expect(state().config.transmitters.tx2.load).toBe(false);
  state().setConfigValue("transmitters.tx2.onAir", true);
  expect(state().applyConfigChanges()).toBe(true);
  expect(state().config.transmitters.tx1).toMatchObject({ onAir: false, load: false });
  state().setConfigValue("transmitters.tx1.load", true);
  expect(state().applyConfigChanges()).toBe(true);
  expect(state().derived.voting.activeTransmitter).toBe("tx2");
  expect(state().derived.effectiveTransmitters.tx1.load).toBe(true);
});

it.each(["LCU", "PMDT", "F7"] as const)("standby LOAD via %s does not postpone a qualifying on-air fault", source => {
  const store = createVorPmdtStore();
  const state = store.getState;
  const profile = createDefaultDvor1150aConfig();
  profile.station.standbyMode = "Hot Standby";
  profile.monitor.votingLogic = "OR";
  profile.transmitters.tx1.offsets.referenceModulationScale = 50;
  state().replaceConfig(profile);
  state().login("SEC3", "THREE");
  state().lcuCommand("local");
  state().advanceMonitorTime(4.9);
  if (source === "LCU") expect(state().lcuCommand("load", "tx2")).toBe(true);
  else if (source === "PMDT") expect(state().setTransmitterMode("tx2", "load")).toBe(true);
  else {
    state().setConfigValue("transmitters.tx2.load", true);
    expect(state().applyConfigChanges()).toBe(true);
  }
  expect(state().derived.voting.activeTransmitter).toBe("tx1");
  state().advanceMonitorTime(0.1);
  expect(state().derived.voting.activeTransmitter).toBe("tx2");
  expect(state().config.transmitters.tx1).toMatchObject({ onAir: false, load: false });
});

it.each(["LCU", "PMDT", "F7"] as const)("standby OFF via %s leaves the on-air protection deadline intact", source => {
  const store = createVorPmdtStore();
  const state = store.getState;
  const profile = createDefaultDvor1150aConfig();
  profile.station.standbyMode = "Hot Standby";
  profile.transmitters.tx2.load = true;
  profile.monitor.votingLogic = "OR";
  profile.transmitters.tx1.offsets.referenceModulationScale = 50;
  state().replaceConfig(profile);
  state().login("SEC3", "THREE");
  state().lcuCommand("local");
  state().advanceMonitorTime(4.9);
  if (source === "LCU") expect(state().lcuCommand("off", "tx2")).toBe(true);
  else if (source === "PMDT") expect(state().setTransmitterMode("tx2", "off")).toBe(true);
  else {
    state().setConfigValue("transmitters.tx2.load", false);
    expect(state().applyConfigChanges()).toBe(true);
  }
  expect(state().derived.voting.activeTransmitter).toBe("tx1");
  state().advanceMonitorTime(0.1);
  expect(state().derived.voting.activeTransmitter).toBeNull();
  expect(state().protectionState).toMatchObject({ phase: "cold-transfer", target: "tx2", remaining: 20 });
});

it("an automatic restart brings up only the selected TX, not the other into LOAD", () => {
  const store = createVorPmdtStore();
  const state = store.getState;
  const profile = createDefaultDvor1150aConfig();
  profile.station.standbyMode = "Hot Standby";
  profile.station.automaticRestartsEnabled = true;
  profile.monitor.votingLogic = "OR";
  profile.transmitters.tx2.offsets.referenceModulationScale = 50;
  state().replaceConfig(profile);
  state().lcuCommand("local");
  expect(state().lcuCommand("antenna", "tx2")).toBe(true);
  state().advanceMonitorTime(5);
  expect(state().protectionState).toMatchObject({ phase: "restart-wait", target: "tx1", remaining: 50 });
  state().advanceMonitorTime(50);
  expect(state().derived.voting.activeTransmitter).toBe("tx1");
  expect(state().derived.effectiveTransmitters.tx2.load).toBe(false);
});

it("offers only OFF 2 for a pending TX2 restart during a temporary legacy single-TX configuration", () => {
  const profile = createDefaultDvor1150aConfig();
  profile.monitor.votingLogic = "OR";
  profile.station.automaticRestartsEnabled = true;
  s().replaceConfig(profile);
  s().login("SEC3", "THREE");
  s().lcuCommand("local");
  expect(s().lcuCommand("antenna", "tx2")).toBe(true);
  s().setConfigValue("transmitters.tx1.enabled", false);
  s().setConfigValue("transmitters.tx2.offsets.referenceModulationScale", 50);
  expect(s().applyConfigChanges()).toBe(true);
  s().advanceMonitorTime(5);
  expect(s().protectionState).toMatchObject({ phase: "restart-wait", target: "tx2", remaining: 50 });
  s().setConfigValue("station.transmitterConfig", "Single Transmitter");
  expect(s().applyConfigChanges()).toBe(true);
  render(<LcuPanel />);
  for (const name of ["ANTENNA 2", "MAIN SELECT 2", "LOAD 2"]) {
    expect(screen.getByRole("button", { name })).toBeDisabled();
  }
  expect(screen.getByRole("button", { name: "OFF 2" })).toBeEnabled();
  click("OFF 2");
  expect(s().protectionState).toMatchObject({ phase: "lockout", remaining: 50, target: null });
  expect(screen.getByRole("button", { name: "OFF 2" })).toBeDisabled();
  act(() => {
    s().setConfigValue("station.transmitterConfig", "Dual Transmitters");
    expect(s().applyConfigChanges()).toBe(true);
    s().advanceMonitorTime(50);
  });
  expect(s().derived.voting.activeTransmitter).toBeNull();
  expect(forward("tx2")).toBe(0);
});
