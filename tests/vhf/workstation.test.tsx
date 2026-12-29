import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { VhfSimulator } from "@/modules/operations/vhf/VhfSimulator";
import { Remote } from "@/modules/operations/vhf/Remote";
import { initial, snapshot } from "@/modules/operations/vhf/engine";
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const click = (name: string | RegExp) => fireEvent.click(button(name));
it("opens two separate workstations and keeps their independent devices and MDT membership", () => {
  render(<VhfSimulator lang="en" />);
  click("RCMS");
  expect(screen.getByRole("region", { name: "RCMS" })).toBeVisible();
  expect(screen.getByRole("region", { name: "World map" })).toBeVisible();
  click(/^RX · RA/);
  click("MDT");
  expect(screen.getByRole("region", { name: "MDT" })).toBeVisible();
  expect(screen.queryByRole("region", { name: "World map" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Events" })).toBeNull();
  click("Tree view");
  click("Remove RA-7203");
  click("RCMS");
  expect(button(/^RX · RA/)).toHaveAttribute("aria-pressed", "true");
  click("MDT");
  expect(button("Add RA-7203")).toBeVisible();
  click("Add RA-7203");
  expect(button(/^RX · RA/)).toHaveAttribute("aria-pressed", "true");
});
it("hides telemetry on a lost radio instead of leaking live frequency and RSSI; other device stays available", () => {
  const panel = (state: ReturnType<typeof initial>) => (
    <Remote
      mode="rcms"
      state={state}
      view={snapshot(state)}
      send={vi.fn()}
      lang="en"
    />
  );
  const start = initial();
  const { rerender } = render(panel(start));
  click(/^RX · RA/);
  const lost = initial({
    values: { rxFrequency: 126175, rssi: 33 },
    connections: { rxAc: false, rxDc: false },
  });
  rerender(panel(lost));
  expect(screen.queryByText(/126\.175/)).toBeNull();
  expect(screen.getByText(/Telemetry unavailable/)).toBeVisible();
  click(/^TX · TA/);
  expect(screen.getByText("118.000")).toBeVisible();
});
it("stages edits across tabs, validates the full batch, clears, and applies only on Save using MDT evidence", () => {
  let state = initial();
  render(
    <VhfSimulator
      initialState={state}
      onState={(v) => {
        state = v;
      }}
      lang="en"
    />,
  );
  click("MDT");
  const edit = (label: RegExp, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  edit(/^Frequency \(MHz\)/, "118.003");
  expect(button("Save")).toBeDisabled();
  click("Clear changes");
  expect(screen.getByLabelText(/^Frequency \(MHz\)/)).toHaveValue("118.000");
  edit(/^Frequency \(MHz\)/, "118.025");
  click("RF");
  edit(/Output power/, "43");
  expect(state.values.txPower).toBe(47);
  expect(state.values.txFrequency).toBe(118000);
  click("Save");
  expect(state.values.txPower).toBe(43);
  expect(state.values.txFrequency).toBe(118025);
  expect(state.events.filter((e) => e.command.source === "mdt")).toHaveLength(
    2,
  );
  click("Front panel");
  expect(
    within(screen.getByRole("region", { name: /TRANSMITTER/ })).getByRole(
      "group",
    ),
  ).toHaveTextContent("118.025");
});
it("does not save restricted fields or reuse drafts after the online path drops and recovers", () => {
  const send = vi.fn();
  const ui = (state: ReturnType<typeof initial>) => (
    <Remote
      mode="mdt"
      lang="en"
      state={state}
      view={snapshot(state)}
      send={send}
    />
  );
  const a = initial({ allowed: ["txFrequency"] });
  const { rerender } = render(ui(a));
  fireEvent.change(screen.getByLabelText("Frequency (MHz)"), {
    target: { value: "118.025" },
  });
  click("RF");
  expect(screen.getByLabelText(/Output power/)).toBeDisabled();
  rerender(ui(initial({ connections: { lan1: false, lan2: false } })));
  expect(screen.queryByLabelText(/Output power/)).toBeNull();
  rerender(ui(a));
  expect(button("Save")).toBeDisabled();
  expect(send).not.toHaveBeenCalled();
});
it("permits remote ACK of an unpowered unit via a reachable rack and never shows disconnected live values", () => {
  const state = initial({ values: { txOn: false } });
  const send = vi.fn();
  render(
    <Remote
      mode="rcms"
      state={state}
      view={snapshot(state)}
      send={send}
      lang="en"
    />,
  );
  expect(screen.getByText(/Telemetry unavailable/)).toBeVisible();
  expect(snapshot(state).alarms.map((a) => a.id)).toContain("txPowerLoss");
  expect(button(/^Acknowledge TX offline/i)).toBeEnabled();
});
it("does not let a reset command silently override another staged field", () => {
  const state = initial();
  render(
    <Remote
      mode="mdt"
      state={state}
      view={snapshot(state)}
      send={vi.fn()}
      lang="en"
    />,
  );
  fireEvent.change(screen.getByLabelText("Frequency (MHz)"), {
    target: { value: "118.025" },
  });
  fireEvent.change(screen.getByLabelText("Preset"), {
    target: { value: "Restore factory settings" },
  });
  expect(button("Save")).toBeDisabled();
});
it("keeps local exercises isolated: RCMS ACK and MDT squelch only through their respective applications", () => {
  render(<VhfSimulator lang="en" />);
  click("RCMS");
  click("Practise RCMS");
  expect(screen.queryByText("Simulation settings")).toBeNull();
  expect(screen.queryByRole("button", { name: "MDT" })).toBeNull();
  click("Check attempt");
  expect(screen.getByRole("alert")).toHaveTextContent("Not complete");
  click(/^Acknowledge High SWR/);
  click(/^Acknowledged/);
  click("Check attempt");
  expect(screen.getByText("Complete.")).toBeVisible();
  click("Return to rack");
  click("MDT");
  click("Practise MDT");
  click(/^RX · RA/);
  const input = screen.getByLabelText("RSSI SQ level (dBµV)");
  expect(input).toHaveValue(35);
  fireEvent.change(input, { target: { value: "10" } });
  click("Check attempt");
  expect(screen.queryByText("Complete.")).toBeNull();
  click("Save");
  click("Check attempt");
  expect(screen.getByText("Complete.")).toBeVisible();
  click("Return to rack");
  click("MDT");
  click(/^RX · RA/);
  expect(screen.getByLabelText("RSSI SQ level (dBµV)")).toHaveValue(20);
});
it("does not credit acknowledgement alone without reviewing the ACK tab", () => {
  render(<VhfSimulator lang="en" />);
  click("RCMS");
  click("Practise RCMS");
  click(/^Acknowledge High SWR/);
  click("Check attempt");
  expect(screen.queryByText("Complete.")).toBeNull();
  click(/^Acknowledged/);
  click("Check attempt");
  expect(screen.getByText("Complete.")).toBeVisible();
});
it("does not post any part of a mixed batch when simulation rejects a later write", () => {
  const state = initial();
  const send = vi.fn();
  render(
    <Remote
      mode="mdt"
      state={state}
      view={snapshot(state)}
      send={send}
      lang="en"
    />,
  );
  fireEvent.change(screen.getByLabelText("Frequency (MHz)"), {
    target: { value: "118.025" },
  });
  click("Interface");
  fireEvent.change(screen.getByLabelText("LAN / TCP port"), {
    target: { value: "3009" },
  });
  click("VoIP");
  fireEvent.click(screen.getByLabelText("SIP enabled"));
  click("Save");
  expect(send).not.toHaveBeenCalled();
  expect(screen.getByText(/mdt-offline/)).toBeVisible();
});
