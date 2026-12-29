import { fireEvent, render, screen } from "@testing-library/react";
import { it, expect, vi } from "vitest";
import { Diagram, Rear } from "@/modules/operations/vhf/Wiring";
import { initial, snapshot, transition } from "@/modules/operations/vhf/engine";

it("routes both ends of a transceiver link through the engine", () => {
  const state = initial();
  const send = vi.fn();
  render(<Rear state={state} view={snapshot(state)} lang="vi" send={send} />);
  for (const name of ["TX RX", "RX REM"]) {
    fireEvent.click(screen.getByRole("button", { name }));
    expect(send).toHaveBeenLastCalledWith({
      type: "connect",
      key: "link",
      end: name === "TX RX" ? "tx" : "rx",
      value: false,
      source: "rear",
    });
  }
  expect(screen.getByText(/RX_BUSY/)).toBeVisible();
});
it("shows source and can open monitoring without resetting the run", () => {
  const state = initial();
  const send = vi.fn(),
    open = vi.fn();
  render(
    <Diagram
      state={state}
      view={snapshot(state)}
      lang="en"
      send={send}
      open={open}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: /^PA / }));
  expect(screen.getByText(/PDF 223/)).toBeVisible();
  expect(send).toHaveBeenCalledWith({
    type: "inspect",
    source: "diagram",
    key: "pa",
  });
  fireEvent.click(screen.getByRole("button", { name: "RCMS" }));
  expect(open).toHaveBeenCalledWith("rcms", "tx");
});
it("connects the receiver feed at the BNC only on shared antenna profiles", () => {
  const state = initial({ values: { sharedAntenna: true } });
  const send = vi.fn();
  render(<Rear state={state} view={snapshot(state)} lang="en" send={send} />);
  fireEvent.click(screen.getByRole("button", { name: "TX RECEIVER" }));
  expect(send).toHaveBeenCalledWith({
    type: "connect",
    source: "rear",
    key: "rxAnt",
    end: "tx",
    value: false,
  });
});

it("keeps the PSU supervision bus independent of the transceiver and external two-wire line", () => {
  const state = initial();
  const send = vi.fn();
  render(<Rear state={state} view={snapshot(state)} lang="en" send={send} />);
  expect(snapshot(state).psuBite).toBe(true);
  for (const name of ["TX REM", "PSU REM1", "PSU REM2", "TX RX", "RX REM"]) {
    fireEvent.click(screen.getByRole("button", { name }));
    const next = transition(state, send.mock.lastCall?.[0]);
    expect(snapshot(next).psuBite, name).toBe(
      !["TX REM", "PSU REM1"].includes(name),
    );
    expect(next.connections.link, name).toBe(
      !["TX RX", "RX REM"].includes(name),
    );
    expect(next.connections.rem2, name).toBe(name !== "PSU REM2");
  }
});
it("disconnects analogue PTT when the external branch is open, not PSU BITE", () => {
  const s = initial({ values: { keySource: "Txkey" } });
  const press = { type: "press", source: "rear" } as const;
  const live = transition(s, press);
  expect(snapshot(live).keyed).toBe(true);
  const open = transition(live, {
    type: "connect",
    source: "rear",
    key: "rem2",
    value: false,
  });
  expect(snapshot(open).keyed).toBe(false);
  expect(snapshot(open).psuBite).toBe(true);
  expect(transition(open, press).events.at(-1)?.accepted).toBe(false);
});

function diagramFor(state: ReturnType<typeof initial>) {
  return <Diagram state={state} view={snapshot(state)} lang="en" send={vi.fn()} open={vi.fn()} />;
}

it("loses the selected Line path on REM2 unplug even with MIC, SIP and PSU BITE available", () => {
  const state = initial({ values: { audioSource: "Line" } });
  const { rerender } = render(diagramFor(state));
  const input = screen.getByRole("button", { name: /^Mic \/ Line \/ VoIP/ });
  const mod = screen.getByRole("button", { name: /^TX MOD/ });
  expect(input).toHaveAttribute("data-state", "normal");
  expect(mod).toHaveAttribute("data-line", "path");
  const unplugged = transition(state, { type: "connect", source: "rear", key: "rem2", value: false });
  expect(unplugged.connections).toMatchObject({ mic: true, rem: true, rem2: false });
  expect(snapshot(unplugged)).toMatchObject({ sip: "connected", psuBite: true });
  rerender(diagramFor(unplugged));
  expect(input).toHaveAttribute("data-state", "off");
  expect(mod).toHaveAttribute("data-line", "lost");
});

it.each([
  ["Mic", initial({ values: { audioSource: "Mic" }, connections: { mic: false } }), "off"],
  ["VoIP", initial({ values: { audioSource: "VoIP", jitterMs: 1000 } }), "off"],
  ["IpTRx", initial({ values: { audioSource: "IpTRx", forceMute: true } }), "off"],
  ["Modgen", initial({ values: { audioSource: "Modgen", sipEnabled: false }, connections: { mic: false, rem: false } }), "normal"],
  ["Auto without a complete line", initial({ values: { sipEnabled: false }, connections: { mic: false, rem2: false } }), "off"],
  ["Auto with a complete line", initial({ values: { sipEnabled: false }, connections: { mic: false } }), "normal"],
  ["Auto keyed from a disconnected mic", transition(initial({ connections: { mic: false } }), { type: "press", source: "front" }), "off"],
] as const)("shows only eligible TX audio for %s", (_, state, status) => {
  render(diagramFor(state));
  expect(screen.getByRole("button", { name: /^Mic \/ Line \/ VoIP/ })).toHaveAttribute("data-state", status);
});
