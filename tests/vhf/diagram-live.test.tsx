import { render, screen, fireEvent } from "@testing-library/react";
import { it, expect, vi } from "vitest";
import {
  initial,
  transition,
  snapshot,
  type State,
} from "@/modules/operations/vhf/engine";
import { Diagram } from "@/modules/operations/vhf/Wiring";
import { Rack } from "@/modules/operations/vhf/Rack";
const mount = (state: State, open = vi.fn()) => (
  <Diagram
    state={state}
    view={snapshot(state)}
    open={open}
    send={vi.fn()}
    lang="en"
  />
);
const node = (id: string) => document.querySelector(`[data-block="${id}"]`)!;
const edge = (id: string) => document.querySelector(`[data-edge="${id}"]`)!;
it("routes independent RX power and shows all relevant PSU status even when the output lead is unplugged", () => {
  const { rerender } = render(mount(initial()));
  expect(edge("psu:tx")).toHaveAttribute("data-state", "live");
  expect(edge("rxPower:rx")).toHaveAttribute("data-state", "live");
  expect(edge("tx:rx")).toBeNull();
  rerender(mount(initial({ connections: { txDc: false } })));
  expect(edge("psu:tx")).toHaveAttribute("data-state", "off");
  expect(node("psu")).toHaveTextContent("28.0 V");
  expect(edge("rxPower:rx")).toHaveAttribute("data-state", "live");
});
it("resolves receive gates, separate VoIP and management paths and keyed RF", () => {
  const { rerender } = render(mount(initial()));
  expect(edge("sq:audio")).toHaveAttribute("data-state", "live");
  rerender(
    mount(
      initial({
        values: { sqMode: "RSSI", rssiThreshold: 35, jitterMs: 1000 },
      }),
    ),
  );
  expect(edge("sq:audio")).toHaveAttribute("data-state", "off");
  expect(node("sip")).toHaveTextContent("CONNECTED");
  expect(edge("sip:rrc")).toHaveAttribute("data-state", "off");
  expect(edge("lan:rcms")).toHaveAttribute("data-state", "live");
  rerender(
    mount(
      transition(initial(), { type: "press", source: "front", unit: "tx" }),
    ),
  );
  expect(edge("pa:txAnt")).toHaveAttribute("data-state", "live");
  expect(node("pa")).toHaveTextContent("50.0 W");
});
it("locates BITE and PSU alarms precisely without inventing critical AL lights", () => {
  const { rerender } = render(mount(initial({ connections: { rem: false } })));
  expect(node("bus")).toHaveAttribute("data-state", "off");
  expect(node("alarm")).not.toHaveAttribute("data-state", "alarm");
  rerender(mount(initial({ values: { psuTemperature: 86 } })));
  expect(node("alarm")).toHaveAttribute("data-state", "alarm");
  expect(node("alarm")).toHaveTextContent("TX ON");
  rerender(
    mount(
      initial({ connections: { rem: false }, values: { psuTemperature: 86 } }),
    ),
  );
  expect(node("alarm")).toHaveTextContent("TX OFF");
});
it("highlights the right rack unit, passes its id, and only offers authorized exits", () => {
  const open = vi.fn();
  const state = initial();
  render(
    <Diagram
      state={state}
      view={snapshot(state)}
      lang="en"
      send={vi.fn()}
      open={open}
      panels={["rack", "diagram"]}
    />,
  );
  fireEvent.click(node("rxRf"));
  expect(screen.queryByRole("button", { name: "MDT" })).toBeNull();
  expect(document.querySelector("[data-location=rx]")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  fireEvent.click(screen.getByRole("button", { name: "Open rack" }));
  expect(open).toHaveBeenCalledWith("rack", "rx");
});
it("focuses the actual faceplate requested by the diagram", () => {
  const state = initial();
  render(
    <Rack
      state={state}
      view={snapshot(state)}
      send={vi.fn()}
      lang="en"
      focusUnit="rx"
    />,
  );
  expect(document.querySelector("[data-zoom=rx]")).toBeTruthy();
});
it("keeps the read-only diagram synchronized during a real local PTT press with no simulated command shortcuts", () => {
  const state = initial();
  const send = vi.fn();
  const panel = (s: State) => (
    <Rack state={s} view={snapshot(s)} send={send} lang="en" showTrace />
  );
  const { rerender } = render(panel(state));
  fireEvent.click(screen.getByRole("button", { name: "Signal trace" }));
  expect(screen.getByRole("group", { name: "Signal trace" })).toHaveTextContent(
    "0.0 W",
  );
  fireEvent.pointerDown(screen.getByRole("button", { name: /^TX PTT/ }), {
    pointerId: 2,
    button: 0,
  });
  expect(send).toHaveBeenCalledTimes(1);
  const keyed = transition(state, send.mock.lastCall?.[0]);
  rerender(panel(keyed));
  expect(screen.getByRole("group", { name: "Signal trace" })).toHaveTextContent(
    "50.0 W",
  );
  fireEvent.pointerUp(screen.getByRole("button", { name: /^TX PTT/ }), {
    pointerId: 2,
  });
  expect(send.mock.lastCall?.[0].type).toBe("release");
  rerender(panel(transition(keyed, send.mock.lastCall?.[0])));
  expect(screen.getByRole("group", { name: "Signal trace" })).toHaveTextContent(
    "0.0 W",
  );
});
it("routes the mapped RX alarm independently from PA and distinguishes standby, recorder and the REM2 branch", () => {
  const { rerender } = render(mount(initial({ faults: { rxRf: true } })));
  expect(node("rxRf")).toHaveAttribute("data-state", "alarm");
  expect(node("pa")).not.toHaveAttribute("data-state", "alarm");
  rerender(
    mount(
      initial({
        values: { txStandby: true, recorder: true },
        connections: { rem2: false },
      }),
    ),
  );
  expect(node("pa")).toHaveAttribute("data-state", "standby");
  expect(edge("stream:rec")).toHaveAttribute("data-state", "live");
  expect(node("lineOut")).toHaveAttribute("data-state", "off");
  expect(node("bus")).toHaveAttribute("data-state", "live");
});
it("keeps block references distinct and flags the real management branch even when the other protocol is up", () => {
  const { rerender } = render(mount(initial({ faults: { rcms: true } })));
  const blocks = Array.from(
    document.querySelectorAll<HTMLElement>("[data-block]"),
  );
  expect(new Set(blocks.map((n) => n.dataset.block)).size).toBe(blocks.length);
  expect(blocks.length).toBeGreaterThan(25);
  for (const b of blocks) {
    fireEvent.click(b);
    expect(b).toHaveAttribute("aria-pressed", "true");
    expect(document.querySelector("aside")).toHaveTextContent(/PDF \d+/);
  }
  expect(edge("snmp:rcmsEvent")).toHaveAttribute("data-state", "off");
  expect(edge("tcp:mdt")).toHaveAttribute("data-state", "live");
  rerender(mount(initial({ values: { txTcp: 3009 } })));
  expect(edge("tcp:mdt")).toHaveAttribute("data-state", "off");
  expect(edge("snmp:rcmsEvent")).toHaveAttribute("data-state", "live");
});
it("does not label receiver measurements as live after the RF cable is removed or a standby path is inactive", () => {
  const { rerender } = render(
    mount(initial({ connections: { rxAnt: false } })),
  );
  expect(node("rxRf")).toHaveTextContent("—");
  expect(edge("rxAnt:rxRf")).toHaveAttribute("data-state", "off");
  rerender(mount(initial({ values: { rxStandby: true } })));
  expect(edge("rxAnt:rxRf")).toHaveAttribute("data-state", "standby");
});
it("shows the equipment at the end of each independent cable and does not confuse loss of REM2 with loss of power", () => {
  const state = initial({ connections: { rem2: false } });
  render(mount(state));
  fireEvent.click(node("lineOut"));
  expect(document.querySelector("aside")).toHaveTextContent("PSU REM2");
  expect(node("bus")).toHaveAttribute("data-state", "live");
  expect(edge("psu:tx")).toHaveAttribute("data-state", "live");
});
it("displays configuration without signal as distinct from an active VoIP transport or a BITE event", () => {
  render(
    mount(
      initial({ values: { voipOut: false }, connections: { rxAnt: false } }),
    ),
  );
  expect(node("rxRf")).toHaveTextContent("—");
  expect(node("afIp")).toHaveAttribute("data-state", "off");
  expect(edge("sip:rrc")).toHaveAttribute("data-state", "live");
  expect(node("rcmsEvent")).toHaveTextContent("ON");
});

it("withholds numeric SWR on an idle antenna even with a high SWR alarm", () => {
  render(mount(initial({ faults: { highSwr: true } })));
  expect(node("txAnt")).toHaveTextContent("SWR —");
});
