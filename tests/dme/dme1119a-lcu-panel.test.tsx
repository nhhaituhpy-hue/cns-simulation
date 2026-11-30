import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { create } from "zustand";
import { cloneDefaultDmePmdtData } from "@/lib/dme-pmdt-defaults";
import type { DmeCabinetLedState } from "@/lib/dme1119a/cabinet-leds";
import { dmeLcuAlarmKeys, dmeLcuScreen } from "@/lib/dme1119a/lcu-display";
import { Dme1119aBlockDiagram } from "@/modules/devices/dme-1119a/dme-1119a-block-diagram";
import { Dme1119aCabinet } from "@/modules/devices/dme-1119a/dme-1119a-cabinet";
import { Dme1119aModuleFaceplate } from "@/modules/devices/dme-1119a/dme-1119a-module-faceplates";
import { LcuPanel } from "@/modules/devices/dvor-1150a/dvor-block-diagram";

// Exercise UI against the shared contract, not the store's RF/qualification engine.
vi.mock("@/stores/dme-pmdt-store", () => ({
  useDmePmdtStore: Object.assign(
    (selector: (state: Fixture) => unknown) => fixture(selector),
    { getState: () => fixture.getState() },
  ),
}));

function makeState() {
  const data = cloneDefaultDmePmdtData();
  data.connected = true;
  data.local = false;
  data.rmsConfigStation.transmitterConfig = "Dual Transmitters";
  data.rmsConfigStation.monitorConfig = "Dual Monitors";
  data.rmsConfigStation.hotStandby = true;
  data.integralData = data.integralData.map((row) => row.label === "Tx Power"
    ? { ...row, mon1Value: "111", mon2Value: "222", mon2Status: "red" }
    : row);
  data.standbyData = data.standbyData.map((row) => row.label === "Tx Power"
    ? { ...row, mon1Value: "333", mon2Value: "444" }
    : row);
  const lcuMonitors: DmeCabinetLedState["lcu"]["monitors"] = {
    integral: { 1: "normal", 2: "normal" },
    standby: { 1: "normal", 2: "normal" },
  };
  return {
    data,
    lcuMonitors,
    lcuPage: 0,
    lcuVolume: 60,
    lcuLampTest: false,
    lcuSilencedKeys: [] as string[],
    refreshClock: vi.fn(),
    checkActivity: vi.fn(),
    recordActivity: vi.fn(),
    setLcuPage: vi.fn((page: number) => {
      const { count } = dmeLcuScreen(fixture.getState().data, 0);
      fixture.setState({ lcuPage: ((page % count) + count) % count });
    }),
    setLcuLampTest: vi.fn((held: boolean) => { fixture.setState({ lcuLampTest: held }); }),
    setLcuVolume: vi.fn((volume: number) => { fixture.setState({ lcuVolume: volume }); }),
    lcuCommand: vi.fn(),
  };
}
type Fixture = ReturnType<typeof makeState>;
const fixture = create<Fixture>(makeState);

function updateData(update: (data: Fixture["data"]) => void) {
  const data = structuredClone(fixture.getState().data);
  update(data);
  act(() => fixture.setState({ data }));
}

const key = (name: string) => screen.getByRole("button", { name });
const fullPanel = () => <Dme1119aModuleFaceplate kind="lcu" blockId="lcu" />;
const cabinet = () => <Dme1119aCabinet surface="front" selectedHotspotIds={new Set()} onSelect={vi.fn()} />;

function expectBothLamps(container: HTMLElement, id: string, on: boolean) {
  const lamps = [...container.querySelectorAll(`[data-led="${id}"]`)];
  expect(lamps).toHaveLength(2);
  for (const lamp of lamps) expect(lamp).toHaveAttribute("data-on", String(on));
}

beforeEach(() => fixture.setState(makeState()));

describe("DME 1119A LCU faceplate UI", () => {
  it("uses the DVOR full-size chassis and identical physical control markup for DME", () => {
    const dme = render(fullPanel()).container.querySelector('[data-faceplate="selex-lcu"]');
    const dvor = render(<LcuPanel />).container.querySelector('[data-faceplate="selex-lcu"]');
    expect.assert(dvor);
    expect.assert(dme);

    // Compare tag, class, placement in the tree and printed legends, excluding live LCD text and model state.
    function geometry(el: Element): unknown {
      const part = el.getAttribute("data-lcu-part");
      return [el.tagName, el.className, part, el.getAttribute("data-lcu-control"), el.getAttribute("data-lcu-lamp"),
        el.getAttribute("data-lcu-channel"), ...Array.from(el.childNodes).flatMap((node) => {
          if (part === "lcd" && !(node instanceof Element && node.matches('[data-lcu-part="lcd-keys"]'))) return [];
          if (node instanceof Element) return node.matches("output.sr-only") ? [] : [geometry(node)];
          const text = node.textContent?.trim();
          return text ? [text] : [];
        })];
    }
    expect(geometry(dme)).toEqual(geometry(dvor));
    expect([...dme.querySelectorAll("fieldset > legend")].map(el => el.textContent)).toEqual(["TRANSMITTER", "MONITOR", "SYSTEM"]);
    expect(dme.querySelectorAll('[data-lcu-part="monitor"] [data-lcu-lamp^="monitor-"]')).toHaveLength(12);
    expect(dme.querySelectorAll("[data-lcu-control]")).toHaveLength(18);
    expect(new Set([...dme.querySelectorAll("[data-led]")].map(el => el.getAttribute("data-led"))).size).toBe(29);
    expect(dme.querySelector('[data-lcu-lamp="system-lcu-power"]')).toHaveAttribute("data-led", "lcu-system-lcu-power-on");
  });

  it("checks PMDT inactivity on diagram mount and ticks without recording PMDT activity", () => {
    vi.useFakeTimers();
    try {
      const { refreshClock, checkActivity, recordActivity } = fixture.getState();
      const { unmount } = render(<Dme1119aBlockDiagram />);
      expect(checkActivity).toHaveBeenCalledTimes(1);
      expect(refreshClock).toHaveBeenCalledTimes(1);
      act(() => vi.advanceTimersByTime(2_000));
      expect(checkActivity).toHaveBeenCalledTimes(3);
      expect(refreshClock).toHaveBeenCalledTimes(3);
      unmount();
      act(() => vi.advanceTimersByTime(1_000));
      expect(checkActivity).toHaveBeenCalledTimes(3);
      expect(recordActivity).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("opens from the block diagram, preserving the cabinet's selection-only hotspot and synchronizing all LCD pages", async () => {
    const user = userEvent.setup();
    render(<Dme1119aBlockDiagram />);
    await user.click(key("Chọn Local Control Unit"));
    const miniature = screen.getByRole("img", { name: "Mặt trước cabinet DME 1119A" });
    const lcd = screen.getByRole("region", { name: "Màn hình LCU" });
    expect(key("Chọn 1A1 LCU")).toHaveAttribute("aria-pressed", "true");
    expect(within(miniature).queryByRole("button", { name: "Next" })).not.toBeInTheDocument();
    expect(screen.queryByText(/faceplate trong explorer là bản dựng tĩnh/i)).not.toBeInTheDocument();

    function page(title: string, value: string) {
      for (const view of [lcd, miniature]) {
        expect(within(view).getByText(title)).toBeInTheDocument();
        expect(within(view).getByText(value, { exact: true })).toBeInTheDocument();
      }
    }
    page("Integral Monitor 1", "111");
    expect(within(lcd).getByText("ERP")).toBeInTheDocument();
    key("Next").focus();
    await user.keyboard("{Enter}");
    page("Integral Monitor 2", "222");
    await user.click(key("Next"));
    page("Standby Monitor 1", "333");
    expect(within(lcd).queryByText("ERP")).not.toBeInTheDocument();
    await user.click(key("Next"));
    page("Standby Monitor 2", "444");
    await user.click(key("Next"));
    updateData((data) => { data.monitorTrigger.monitor2 = "Standby Delay"; });
    page("Triggers", "Standby Delay");
    await user.click(key("Next"));
    expect(fixture.getState().setLcuPage).toHaveBeenLastCalledWith(5);
    page("Integral Monitor 1", "111");
    await user.click(key("Prev"));
    expect(fixture.getState().setLcuPage).toHaveBeenLastCalledWith(-1);
    page("Triggers", "Standby Delay");
    await user.click(key("Main"));
    page("Integral Monitor 1", "111");
  });

  it("renders the complete long trigger values next to their own LCD labels", () => {
    const triggers = { monitor1: "Integral Delay - Interrogation Spacing", monitor2: "Standby Delay - Interrogation Spacing" } as const;
    updateData(data => { data.monitorTrigger = triggers; });
    render(fullPanel());
    fireEvent.click(key("Prev"));
    const lcd = within(screen.getByRole("region", { name: "Màn hình LCU" }));
    expect(lcd.getByText("5/5")).toBeInTheDocument();
    expect(lcd.getByText("Monitor 1").nextElementSibling).toHaveTextContent(triggers.monitor1);
    expect(lcd.getByText("Monitor 2").nextElementSibling).toHaveTextContent(triggers.monitor2);
  });

  it("routes physical commands with native controls and disables starts for Remote, interlock, single and loss of power", async () => {
    const user = userEvent.setup();
    render(fullPanel());
    const command = fixture.getState().lcuCommand;
    for (const name of ["MAIN SELECT 1", "ANTENNA 1", "LOAD 1", "OFF 1", "INTEGRAL BYPASS", "STANDBY BYPASS"]) {
      expect(key(name)).toBeDisabled();
    }
    await user.click(key("ANTENNA 1"));
    expect(command).not.toHaveBeenCalled();
    await user.click(key("LOCAL CONTROL"));
    expect(command).toHaveBeenLastCalledWith("local");
    updateData((data) => { data.local = true; });
    expect(key("LOCAL CONTROL")).toHaveAttribute("aria-pressed", "true");
    for (const [label, action, tx] of [["MAIN SELECT 2", "main", 2], ["ANTENNA 1", "antenna", 1], ["LOAD 2", "load", 2], ["OFF 1", "off", 1]] as const) {
      await user.click(key(label));
      expect(command).toHaveBeenLastCalledWith(action, tx);
    }
    for (const [label, action] of [["INTEGRAL BYPASS", "integral-bypass"], ["STANDBY BYPASS", "standby-bypass"], ["ALARM SILENCE", "silence"], ["RESET", "reset"]] as const) {
      await user.click(key(label));
      expect(command).toHaveBeenLastCalledWith(action);
    }
    updateData((data) => { data.rmsStatus.interlocked = true; });
    for (const name of ["MAIN SELECT 1", "ANTENNA 1", "LOAD 1"]) expect(key(name)).toBeDisabled();
    expect(key("OFF 1")).toBeEnabled();
    updateData((data) => {
      data.rmsStatus.interlocked = false;
      data.rmsConfigStation.transmitterConfig = "Single Transmitter";
    });
    for (const name of ["MAIN SELECT 2", "ANTENNA 2", "LOAD 1", "LOAD 2", "OFF 2", "STANDBY BYPASS"]) expect(key(name)).toBeDisabled();
    expect(key("ANTENNA 1")).toBeEnabled();
    updateData((data) => { data.connected = false; });
    for (const button of screen.getAllByRole("button")) expect(button).toBeDisabled();
    expect(screen.getByRole("slider", { name: "VOLUME" })).toBeDisabled();
    expect(screen.queryByText("111")).not.toBeInTheDocument();
  });

  it("preserves the selector's zero versus unavailable readings and follows its page count after configuration changes", async () => {
    const user = userEvent.setup();
    render(<>{fullPanel()}{cabinet()}</>);
    const lcd = screen.getByRole("region", { name: "Màn hình LCU" });
    updateData((data) => {
      data.rmsConfigStation.transmitterConfig = "Single Transmitter";
      data.rmsConfigStation.monitorConfig = "Single Monitor";
      data.integralData = data.integralData.map((row) => ({ ...row, mon1Value: row.label === "Tx Power" ? "0" : "—" }));
    });
    for (const view of [lcd, screen.getByRole("img", { name: "Mặt trước cabinet DME 1119A" })]) {
      expect(within(view).getByText("0", { exact: true })).toBeInTheDocument();
      expect(within(view).getAllByText("—").length).toBeGreaterThan(0);
    }
    expect(within(lcd).getByText("1/2")).toBeInTheDocument();
    await user.click(key("Next"));
    expect(within(lcd).getByText("Triggers")).toBeInTheDocument();
    expect(within(lcd).getByText("2/2")).toBeInTheDocument();
    await user.click(key("Next"));
    expect(within(lcd).getByText("Integral Monitor 1")).toBeInTheDocument();
  });

  it("renders qualified LCU indications in both views without overwriting raw monitor card LEDs", () => {
    const { container } = render(<>{fullPanel()}{cabinet()}</>);
    expectBothLamps(container, "lcu-monitor-integral-2-normal", true);
    expectBothLamps(container, "lcu-monitor-integral-2-primary", false);
    const card = container.querySelector('[data-led="monitor-2-normal"]');
    expect(card).toHaveAttribute("data-on", "false");
    act(() => fixture.setState({ lcuMonitors: {
      integral: { 1: "normal", 2: "primary-alarm" },
      standby: { 1: "secondary-alarm", 2: "normal" },
    } }));
    expectBothLamps(container, "lcu-monitor-integral-2-primary", true);
    expectBothLamps(container, "lcu-monitor-integral-2-normal", false);
    expectBothLamps(container, "lcu-monitor-standby-1-secondary", true);
    updateData((data) => {
      data.monitorTransmitterStatus.antennaSelect = 2;
      data.monitors.standby.bypass = true;
      data.rmsStatus.interlocked = true;
      data.rmsStatus.onBattery = true;
    });
    expectBothLamps(container, "lcu-tx2-antenna", true);
    expectBothLamps(container, "lcu-bypass-standby", true);
    expectBothLamps(container, "lcu-system-interlocked-off", true);
    const detail = container.querySelector('[data-faceplate="selex-lcu"]');
    for (const [id, color] of [["monitor-integral-1-normal", "green"], ["monitor-integral-2-primary", "red"],
      ["monitor-standby-1-secondary", "red"], ["bypass-standby", "amber"], ["system-on-battery", "amber"], ["system-interlocked-off", "red"]]) {
      expect(detail?.querySelector(`[data-led="lcu-${id}"]`)).toHaveAttribute("data-color", color);
    }
    updateData((data) => { data.connected = false; });
    expectBothLamps(container, "lcu-tx2-antenna", false);
    expectBothLamps(container, "lcu-system-interlocked-off", false);
    expectBothLamps(container, "lcu-monitor-integral-2-primary", false);
  });

  it("tests lamps only while held, releasing on touch cancellation, outside release, lost capture, blur and unmount", () => {
    const { container, unmount } = render(<>{fullPanel()}{cabinet()}</>);
    const lampTest = key("LAMP TEST");
    const held = () => {
      expect(fixture.getState().lcuLampTest).toBe(true);
      expectBothLamps(container, "lcu-monitor-integral-2-primary", true);
      expectBothLamps(container, "lcu-system-battery-fault", true);
    };
    const released = () => {
      expect(fixture.getState().lcuLampTest).toBe(false);
      expectBothLamps(container, "lcu-monitor-integral-2-primary", false);
    };
    const pointerDown = () => fireEvent.pointerDown(lampTest, { pointerId: 7, pointerType: "touch", button: 0, isPrimary: true });
    pointerDown();
    held();
    fireEvent.pointerUp(window, { pointerId: 8 });
    held();
    fireEvent.pointerUp(window, { pointerId: 7 });
    released();
    pointerDown();
    fireEvent.pointerCancel(lampTest, { pointerId: 7 });
    released();
    pointerDown();
    fireEvent.lostPointerCapture(lampTest, { pointerId: 7 });
    released();
    fireEvent.keyDown(lampTest, { key: " " });
    held();
    fireEvent.keyUp(window, { key: " " });
    released();
    fireEvent.keyDown(lampTest, { key: "Enter" });
    fireEvent.blur(lampTest);
    released();
    pointerDown();
    fireEvent.blur(window);
    released();
    pointerDown();
    updateData((data) => { data.connected = false; });
    released();
    updateData((data) => { data.connected = true; });
    pointerDown();
    held();
    unmount();
    expect(fixture.getState().lcuLampTest).toBe(false);
    expect(fixture.getState().lcuCommand).not.toHaveBeenCalled();
  });

  it("plays and tears down a Web Audio alarm using qualified, unsilenced keys; updates gain with VOLUME", () => {
    const gain = { gain: { value: 0 }, connect: vi.fn(), disconnect: vi.fn() };
    const oscillator = { frequency: { value: 0 }, connect: vi.fn(), disconnect: vi.fn(), start: vi.fn(), stop: vi.fn() };
    const resume = vi.fn().mockResolvedValue(undefined);
    const close = vi.fn().mockResolvedValue(undefined);
    const audioContext = vi.fn(function () {
      return { createOscillator: () => oscillator, createGain: () => gain, state: "suspended", destination: {}, resume, close };
    });
    vi.stubGlobal("AudioContext", audioContext);
    try {
      const { unmount } = render(fullPanel());
      expect(audioContext).not.toHaveBeenCalled();
      fireEvent.pointerUp(window);
      expect(resume).toHaveBeenCalledTimes(1);
      expect(oscillator.start).not.toHaveBeenCalled();
      const active = { integral: { 1: "primary-alarm", 2: "normal" }, standby: { 1: "normal", 2: "normal" } } as const;
      act(() => fixture.setState({ lcuMonitors: active }));
      expect(oscillator.start).toHaveBeenCalledTimes(1);
      expect(resume).toHaveBeenCalled();
      const resumeCalls = resume.mock.calls.length;
      fireEvent.pointerUp(window);
      expect(resume).toHaveBeenCalledTimes(resumeCalls + 1);
      expect(gain.gain.value).toBeGreaterThan(0);
      const baselineGain = gain.gain.value;
      fireEvent.change(screen.getByRole("slider", { name: "VOLUME" }), { target: { value: "30" } });
      expect(fixture.getState().setLcuVolume).toHaveBeenLastCalledWith(30);
      expect(gain.gain.value).toBeCloseTo(baselineGain / 2);
      expect(oscillator.start).toHaveBeenCalledTimes(1);
      updateData((data) => { data.local = true; });
      expect(oscillator.stop).toHaveBeenCalledTimes(1);
      updateData((data) => { data.local = false; });
      expect(oscillator.start).toHaveBeenCalledTimes(2);

      // Use the production selector's opaque keys rather than encoding a second alarm protocol here.
      act(() => fixture.setState({ lcuSilencedKeys: dmeLcuAlarmKeys(fixture.getState().data, active) }));
      expect(oscillator.stop).toHaveBeenCalledTimes(2);
      act(() => fixture.setState({ lcuMonitors: { ...active, standby: { 1: "secondary-alarm", 2: "normal" } } }));
      expect(oscillator.start).toHaveBeenCalledTimes(3);
      fireEvent.change(screen.getByRole("slider", { name: "VOLUME" }), { target: { value: "0" } });
      expect(oscillator.stop).toHaveBeenCalledTimes(3);
      fireEvent.change(screen.getByRole("slider", { name: "VOLUME" }), { target: { value: "40" } });
      expect(oscillator.start).toHaveBeenCalledTimes(4);
      unmount();
      expect(oscillator.stop).toHaveBeenCalledTimes(4);
      expect(audioContext).toHaveBeenCalledTimes(1);
      expect(close).toHaveBeenCalledTimes(1);
      const finalResumeCalls = resume.mock.calls.length;
      fireEvent.pointerUp(window);
      expect(resume).toHaveBeenCalledTimes(finalResumeCalls);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
