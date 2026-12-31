import { StrictMode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { RrcPtt } from "@/modules/operations/vhf/RrcPtt";
import { Stats, Tuning } from "@/modules/operations/vhf/RemoteReadouts";
import { Log } from "@/modules/operations/vhf/RemoteLog";
import { Remote } from "@/modules/operations/vhf/Remote";
import {
  initial,
  snapshot,
  params,
  transition,
  type Alarm,
  type Command,
  type State,
} from "@/modules/operations/vhf/engine";
import { Channels, Editor, Setting } from "@/modules/operations/vhf/RemoteEditor";

afterEach(cleanup);

it("RRC holds once across rerenders, releases on blur, capture loss, cancellation, disconnect and unmount", () => {
  const send = vi.fn();
  const panel = (disabled = false) => (
    <StrictMode>
      <RrcPtt disabled={disabled} send={(c) => send(c)} active={false} lang="en" />
    </StrictMode>
  );
  const { rerender: update, unmount } = render(panel());
  const rerender = (disabled = false) => update(panel(disabled));
  const key = screen.getByRole("button", { name: /PTT/ });
  const hold = () => fireEvent.pointerDown(key, { button: 0, pointerId: 3 });
  const space = { key: " " };
  hold();
  rerender();
  expect(send).toHaveBeenCalledTimes(1);
  fireEvent.pointerUp(window, { pointerId: 4 });
  expect(send).toHaveBeenCalledTimes(1);
  fireEvent.pointerUp(window, { pointerId: 3 });
  hold();
  fireEvent.lostPointerCapture(key, { pointerId: 3 });
  hold();
  fireEvent.pointerCancel(key, { pointerId: 3 });
  hold();
  fireEvent.blur(window);
  hold();
  fireEvent(window, new Event("pagehide"));
  fireEvent.keyDown(key, space);
  fireEvent.keyDown(key, { ...space, repeat: true });
  fireEvent.keyUp(key, space);
  fireEvent.keyDown(key, { key: "Enter" });
  fireEvent.blur(key);
  hold();
  rerender(true);
  hold();
  rerender();
  hold();
  unmount();
  expect(send.mock.calls.map(([c]) => c)).toEqual(
    Array.from({ length: 9 }, () => [
      { type: "press", source: "rrc", unit: "tx" },
      { type: "release", source: "rrc", unit: "tx" },
    ]).flat(),
  );
});

it("keeps the channel designator distinct from the carrier, and never presents an empty channel as CH 00", () => {
  const { rerender } = render(<Tuning khz={118010} channels={[118000, 118010]} lang="en" />);
  expect(screen.getByText("CH 02")).toBeVisible();
  expect(screen.getByText("118.010")).toBeVisible();
  expect(screen.getByText(/118.008333 MHz/)).toBeVisible();
  rerender(<Tuning khz={118005} channels={[118000, 118010]} lang="vi" />);
  expect(screen.getByText(/118.000000 MHz/)).toBeVisible();
  expect(screen.queryByText(/CH 0/)).toBeNull();
});

it("computes availability from overlapping alarm intervals, not ACKs or alerts", () => {
  const pa: Alarm = {
    id: "pa",
    unit: "tx",
    title: "PA",
    severity: "alarm",
    module: "PA",
    page: 222,
    cause: "",
    action: "",
    ack: false,
  };
  const swr = { ...pa, id: "highSwr" };
  const history: State["history"] = [
    { at: 100, status: "active", alarm: pa },
    { at: 200, status: "ack", alarm: pa },
    { at: 300, status: "active", alarm: swr },
    { at: 400, status: "cleared", alarm: pa },
    { at: 600, status: "cleared", alarm: swr },
    { at: 700, status: "active", alarm: { ...pa, severity: "alert" } },
  ];
  render(<Stats history={history} now={1000} lang="vi" />);
  expect(screen.getByText("50.00%")).toBeVisible();
  expect(screen.getByText(/Khả dụng/)).toBeVisible();
});

it("MDT edits typed catalog values with explicit Save, reset and validation including mixed enums", () => {
  const send = vi.fn();
  const param = (key: string) => params.find((p) => p.key === key)!;
  const { rerender } = render(
    <Setting source="mdt" send={send} lang="en" param={param("txPower")} value={47} stored={47} />,
  );
  const field = screen.getByRole("spinbutton");
  const save = screen.getByRole("button", { name: /Save/ });
  fireEvent.change(field, { target: { value: "45.15" } });
  expect(save).toBeDisabled();
  fireEvent.change(field, { target: { value: "45.1" } });
  expect(send).not.toHaveBeenCalled();
  fireEvent.click(save);
  expect(send).toHaveBeenCalledWith({ type: "set", source: "mdt", key: "txPower", unit: "tx", value: 45.1 });
  fireEvent.click(screen.getByRole("button", { name: /Clear changes/ }));
  expect(field).toHaveValue(47);
  rerender(
    <Setting
      key="mute"
      source="rcms"
      send={send}
      lang="en"
      param={param("muteLevel")}
      value="No audio"
      stored="No audio"
    />,
  );
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "-5" } });
  fireEvent.click(screen.getByRole("button", { name: /Save/ }));
  expect(send).toHaveBeenLastCalledWith({
    type: "set",
    source: "rcms",
    key: "muteLevel",
    unit: "rx",
    value: -5,
  });
});

it("validates RRC designators as decimal MHz, sends kHz and refuses exponent syntax", () => {
  const send = vi.fn();
  render(
    <Setting
      source="rrc"
      send={send}
      lang="vi"
      param={params.find((p) => p.key === "rxFrequency")!}
      value={118000}
      stored={118000}
    />,
  );
  const field = screen.getByRole("textbox", { name: /Tần số/ });
  const save = screen.getByRole("button", { name: /Lưu/ });
  for (const value of ["118.020", "1.19e2", "119.0000", ""]) {
    fireEvent.change(field, { target: { value } });
    expect(save).toBeDisabled();
  }
  fireEvent.change(field, { target: { value: "118,005" } });
  fireEvent.click(save);
  expect(send).toHaveBeenCalledWith({
    source: "rrc",
    type: "set",
    unit: "rx",
    key: "rxFrequency",
    value: 118005,
  });
});

it("selects RRC CH 100 across both units or the chosen unit and blocks empty memories", () => {
  const send = vi.fn();
  const tx = Array.from({ length: 100 }, (_, i) => 118000 + 25 * i);
  const rx = [...tx];
  rx[1] = 0;
  const channels = { tx, rx };
  const { rerender } = render(<Channels send={send} source="rrc" lang="en" channels={channels} />);
  const select = screen.getByLabelText("Channel");
  expect(screen.getByRole("option", { name: /CH 02/ })).toBeDisabled();
  fireEvent.change(select, { target: { value: "100" } });
  fireEvent.click(screen.getByRole("button", { name: "Recall" }));
  expect(send).toHaveBeenCalledWith({ source: "rrc", type: "recall", value: 100 });
  rerender(<Channels send={send} source="rrc" lang="en" channels={channels} unit="tx" />);
  expect(screen.getByRole("option", { name: /CH 02/ })).not.toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Recall" }));
  expect(send).toHaveBeenLastCalledWith({ source: "rrc", type: "recall", value: 100, unit: "tx" });
});

it("keeps the MDT catalog independent per unit and locks restricted, service and scenario fields", () => {
  const values = Object.fromEntries(params.map((p) => [p.key, p.default]));
  const props = { values, stored: values, lang: "en", send: vi.fn(), source: "mdt", unit: "tx" } as const;
  const { rerender } = render(<Editor {...props} />);
  const input = () => screen.getByRole("textbox", { name: /Frequency/ });
  expect(input()).toBeEnabled();
  expect(screen.queryByLabelText(/Access control|Service mode/)).toBeNull();
  rerender(<Editor {...props} allowed={["rxFrequency"]} />);
  expect(input()).toBeDisabled();
  rerender(<Editor {...props} values={{ ...values, txLevel: "Restricted" }} />);
  expect(input()).toBeDisabled();
  rerender(<Editor {...props} lock="Service mode" />);
  expect(input()).toBeDisabled();
  rerender(<Editor {...props} unit="rx" />);
  fireEvent.click(screen.getByRole("button", { name: "RX config" }));
  expect(screen.getByLabelText("RSSI SQ level (dBµV)")).toBeEnabled();
  expect(screen.queryByLabelText(/Output power/)).toBeNull();
});

it("RCMS acknowledges without clearing, keeps history separate and includes timer events", () => {
  const send = vi.fn();
  const pa: Alarm = {
    id: "pa",
    unit: "tx",
    title: "PA output power error",
    severity: "alarm",
    module: "PA",
    page: 223,
    cause: "",
    action: "",
    ack: false,
  };
  const props = {
    lang: "en",
    send,
    online: true,
    now: 5200,
    events: [
      {
        seq: 1,
        at: 5000,
        command: { source: "system", type: "tick" },
        accepted: true,
        reason: "timeout",
        runId: "run",
        scenarioId: "tst",
      },
    ],
  } as const;
  const log = (alarms: Alarm[], history: State["history"]) => (
    <Log {...props} events={[...props.events]} alarms={alarms} history={history} />
  );
  const { rerender } = render(log([pa], []));
  fireEvent.click(screen.getByRole("button", { name: /Acknowledge PA/ }));
  expect(send).toHaveBeenCalledWith({ type: "ack", source: "rcms", key: "pa" });
  rerender(log([{ ...pa, ack: true }], []));
  fireEvent.click(screen.getByRole("button", { name: /Acknowledged/ }));
  expect(screen.getByText(pa.title)).toBeVisible();
  rerender(log([], [{ alarm: pa, at: 5000, status: "cleared" }]));
  fireEvent.click(screen.getByRole("button", { name: /History/ }));
  expect(screen.getByText("Cleared")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: /Events/ }));
  expect(screen.getByText(/timeout/i)).toBeVisible();
});

it("RRC shows live dual LAN, targeted frequency, squelch, transport and local-only locks", () => {
  const send = vi.fn();
  const panel = (state: State) => (
    <Remote mode="rrc" lang="en" state={state} view={snapshot(state)} send={send} />
  );
  const { rerender } = render(panel(initial({ connections: { lan1: false } })));
  const button = (name: RegExp) => screen.getByRole("button", { name });
  fireEvent.click(button(/^Tx$/));
  expect(button(/^PTT/)).toBeEnabled();
  fireEvent.click(button(/^Squelch/));
  expect(send).toHaveBeenCalledWith({ source: "rrc", type: "set", unit: "rx", key: "squelch", value: false });
  fireEvent.click(button(/^Radio options$/));
  fireEvent.click(button(/^Rx only$/));
  fireEvent.change(screen.getByLabelText("Frequency (MHz)"), { target: { value: "118.010" } });
  fireEvent.click(button(/^Save · Frequency/));
  fireEvent.click(button(/^Close$/));
  expect(send).toHaveBeenLastCalledWith({
    source: "rrc",
    type: "set",
    unit: "rx",
    key: "rxFrequency",
    value: 118010,
  });
  rerender(panel(initial({ values: { txService: true } })));
  expect(button(/^PTT/)).toBeDisabled();
  expect(screen.getAllByText(/local only/i).length).toBeGreaterThan(0);
  rerender(panel(initial({ connections: { lan1: false, lan2: false } })));
  expect(button(/^PTT/)).toBeDisabled();
  expect(button(/^Squelch/)).toBeDisabled();
  rerender(panel(initial({ values: { secure: 3 } })));
  expect(screen.getAllByText(/SIP auth/i).length).toBeGreaterThan(0);
  expect(button(/^PTT/)).toBeDisabled();
});

it("RCMS and MDT mirror TX AL for a critical PSU BITE alarm only while REM is connected", () => {
  const panel = (state: State, mode:"rcms"|"mdt"="rcms") => (
    <Remote mode={mode} lang="en" state={state} view={snapshot(state)} send={vi.fn()} />
  );
  const lamp = () => screen.getByText("AL");
  const hot = initial({ values: { psuTemperature: 86 } });
  const { rerender } = render(panel(hot));
  expect(lamp()).toHaveAttribute("data-lit", "true");
  rerender(panel(transition(hot, { type: "connect", source: "rear", key: "rem", value: false })));
  expect(lamp()).toHaveAttribute("data-lit", "false");
  rerender(panel(initial({ values: { psuTemperature: 85 } })));
  expect(lamp()).toHaveAttribute("data-lit", "false");
  rerender(panel(hot));
  rerender(panel(hot,"mdt"));
  expect(lamp()).toHaveAttribute("data-lit", "true");
  fireEvent.click(screen.getByRole("button", { name: /RX · RA-7203/ }));
  expect(lamp()).toHaveAttribute("data-lit", "false");
});

it("RCMS tree, alarm ACK, MDT workspace and remote write through the real transition", () => {
  let state = initial({ faults: { pa: true } });
  const send = (c: Command) => {
    state = transition(state, c);
  };
  const panel = (mode:"rcms"|"mdt"="rcms") => <Remote mode={mode} state={state} view={snapshot(state)} send={send} lang="en" />;
  const { rerender } = render(panel());
  const click = (name: RegExp) => fireEvent.click(screen.getByRole("button", { name }));
  click(/^Acknowledge PA/);
  rerender(panel());
  expect(snapshot(state).alarms.find((a) => a.id === "pa")?.ack).toBe(true);
  rerender(panel("mdt"));click(/^Tree view$/);
  click(/^Remove TA-7650/);
  expect(screen.queryByRole("button", { name: /^TX · TA-7650/ })).toBeNull();
  click(/^Add TA-7650/);
  fireEvent.change(screen.getByLabelText("Frequency (MHz)"), { target: { value: "118.010" } });
  click(/^Save$/);
  rerender(panel("mdt"));
  expect(state.values.txFrequency).toBe(118010);
  expect(state.stored.txFrequency).toBe(118010);
  expect(state.events.at(-1)?.command.source).toBe("mdt");
  expect(screen.getByText("118.010")).toBeVisible();
  click(/^RX · RA-7203/);
  expect(screen.getByLabelText("Frequency (MHz)")).toHaveValue("118.000");
});

it("RRC transmission drives the shared carrier and sidetone; standby and volume are independent controls", () => {
  let state = initial();
  const send = (c: Command) => {
    state = transition(state, c);
  };
  const panel = () => <Remote mode="rrc" state={state} view={snapshot(state)} send={send} lang="en" />;
  const { rerender } = render(panel());
  const ptt = screen.getByRole("button", { name: /^PTT/ });
  fireEvent.click(screen.getByRole("button",{name:"Tx"}));
  fireEvent.keyDown(ptt, { key: " " });
  rerender(panel());
  expect(snapshot(state)).toMatchObject({ keyed: true, sidetone: true, txAudio: true });
  fireEvent.keyUp(ptt, { key: " " });
  rerender(panel());
  expect(snapshot(state).keyed).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "Radio options" }));
  fireEvent.click(screen.getByRole("button", { name: /^TX · Standby/ }));
  rerender(panel());
  expect(snapshot(state).txStandby).toBe(true);
  expect(ptt).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: /^TX · Standby/ }));
  rerender(panel());
  expect(snapshot(state).txStandby).toBe(false);
  fireEvent.change(screen.getByRole("spinbutton", { name: /VoIP volume/ }), { target: { value: "35" } });
  fireEvent.click(screen.getByRole("button", { name: /Save · Audio \/ VoIP volume/ }));
  expect(state.values.voipVolume).toBe(35);
  fireEvent.click(screen.getByRole("button",{name:"Close"}));
  fireEvent.click(screen.getByRole("button",{name:"Tx"}));
  expect(ptt).toBeEnabled();
});

it("explains secure-mode and per-unit port locks, inspects active alarms without ACK", () => {
  const send = vi.fn();
  const remote = (state: State,mode:"rcms"|"mdt"="rcms") => (
    <Remote mode={mode} lang="vi" state={state} view={snapshot(state)} send={send} />
  );
  const { rerender } = render(remote(initial({ faults: { pa: true } })));
  fireEvent.click(screen.getByRole("button", { name: "Xem lỗi" }));
  expect(send).toHaveBeenCalledWith({ type: "inspect", source: "rcms", key: "pa" });
  expect(screen.getByText(/Khối khuếch đại công suất/)).toBeVisible();
  rerender(remote(initial({ values: { secure: 2 } })));
  expect(screen.getAllByText(/chặn SNMPv1/i).length).toBeGreaterThan(0);
  rerender(remote(initial({values:{secure:2}}),"mdt"));
  expect(screen.getByLabelText("Tần số (MHz)")).toBeEnabled();
  rerender(remote(initial({ values: { rxTcp: 3009 } }),"mdt"));
  fireEvent.click(screen.getByRole("button", { name: /RX · RA-7203/ }));
  expect(screen.queryByLabelText("Tần số (MHz)")).toBeNull();
  expect(screen.getAllByText(/TCP 3009/).length).toBeGreaterThan(0);
});

it("does not send spurious releases after engine rejects a PA-fault press or drops a lost link", () => {
  let state = initial({ faults: { pa: true } });
  const send = (c: Command) => {
    state = transition(state, c);
  };
  const panel = () => <Remote mode="rrc" state={state} view={snapshot(state)} send={send} lang="en" />;
  const { rerender } = render(panel());
  const key = screen.getByRole("button", { name: /^PTT/ });
  fireEvent.pointerDown(key, { pointerId: 1, button: 0 });
  rerender(panel());
  fireEvent.pointerUp(key, { pointerId: 1 });
  expect(state.events.every((event) => event.reason !== "not-held")).toBe(true);
  state = initial();
  rerender(panel());
  fireEvent.click(screen.getByRole("button",{name:"Tx"}));
  fireEvent.pointerDown(key, { pointerId: 2, button: 0 });
  rerender(panel());
  expect(snapshot(state).keyed).toBe(true);
  send({ type: "fault", source: "trainer", key: "sip", value: true });
  rerender(panel());
  fireEvent.pointerUp(key, { pointerId: 2 });
  expect(state.events.every((event) => event.reason !== "not-held")).toBe(true);
  expect(snapshot(state).keyed).toBe(false);
});

it("RCMS merges alarm edges with operator events, exposing neither trainer commands nor PINs", () => {
  let state = initial();
  state = transition(state, { type: "fault", source: "trainer", key: "pa", value: true });
  state = transition(state, { type: "access", source: "front", unit: "tx", value: "Operator", pin: "1881" });
  render(
    <Log
      events={state.events}
      history={state.history}
      now={state.now}
      lang="en"
      send={vi.fn()}
      online={true}
      alarms={snapshot(state).alarms}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Events" }));
  expect(screen.getByText(/PA output power error/)).toBeVisible();
  expect(screen.queryByText(/trainer|1881/i)).toBeNull();
});

it("MDT stores a selected memory only for the current radio; recall-only runs cannot overwrite it", () => {
  let state = initial({ values: { txFrequency: 118005 } });
  const send = (c: Command) => {
    state = transition(state, c);
  };
  const panel = () => <Remote mode="mdt" state={state} view={snapshot(state)} send={send} lang="en" />;
  const { rerender } = render(panel());
  fireEvent.change(screen.getByLabelText("Channel"), { target: { value: "100" } });
  fireEvent.click(screen.getByRole("button", { name: "Store channel" }));
  rerender(panel());
  expect(state.channels.tx[99]).toBe(118005);
  expect(state.channels.rx[99]).not.toBe(118005);
  state = initial({ allowed: ["recall"] });
  rerender(panel());
  expect(screen.getByRole("button", { name: "Store channel" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Recall" })).toBeEnabled();
});

it("leaves a timed-out PTT held until explicit release; hidden page safely releases it", () => {
  let state = initial({ values: { txTimeout: 5 } });
  const send = (c: Command) => {
    state = transition(state, c);
  };
  const panel = () => <Remote mode="rrc" state={state} view={snapshot(state)} send={send} lang="vi" />;
  const { rerender } = render(panel());
  const button = screen.getByRole("button", { name: /^PTT/ });
  fireEvent.click(screen.getByRole("button",{name:"Tx"}));
  fireEvent.pointerDown(button, { pointerId: 7, button: 0 });
  rerender(panel());
  send({ type: "tick", source: "system", ms: 5000 });
  rerender(panel());
  expect(snapshot(state)).toMatchObject({ keyed: false, timeout: true });
  expect(screen.getByText(/nhả PTT/)).toBeVisible();
  const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
  try {
    fireEvent(document, new Event("visibilitychange"));
  } finally {
    hidden.mockRestore();
  }
  expect(snapshot(state).timeout).toBe(false);
  expect(state.events.at(-1)?.command.type).toBe("release");
});

import { samples, startScenario } from "@/modules/operations/vhf/scenario";
it("dates the handed-over alarm before the run without charging negative time to availability", () => {
  const state = startScenario(samples[4], "run");
  render(<Log {...state} now={1000} online lang="en" send={vi.fn()} alarms={snapshot(state).alarms} />);
  fireEvent.click(screen.getByRole("button", { name: "History" }));
  expect(screen.getAllByText("Before handover (-500 ms)")).toHaveLength(state.history.length);
  fireEvent.click(screen.getByRole("button", { name: "Statistics" }));
  const tx = screen.getByRole("row", { name: /^TX / });
  expect(tx).toHaveTextContent("1.0 s");
  expect(tx).toHaveTextContent("0.00%");
});
