import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { initial, snapshot, transition, type State } from "@/modules/operations/vhf/engine";
import { Remote } from "@/modules/operations/vhf/Remote";
import { VhfSimulator } from "@/modules/operations/vhf/VhfSimulator";

afterEach(cleanup);
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

for (const mode of ["rrc", "vcs"] as const) {
  it.each([
    ["rx", "sidetoneLevel", "Monitor / Sidetone", "VoIP volume"],
    ["tx", "voipVolume", "Audio / VoIP volume", "Sidetone"],
  ] as const)(`${mode} can save the online radio's level with %s off`, (off, key, label, other) => {
    let state = initial({ values: { [off + "On"]: false } });
    expect(snapshot(state)[off]).toBe(false);
    render(<Remote mode={mode} lang="en" state={state} view={snapshot(state)}
      send={(cmd) => { state = transition(state, cmd); }} />);
    click(mode === "rrc" ? "Radio options" : "Settings");
    const level = screen.getByRole("spinbutton", { name: new RegExp(label) });
    expect(level).toBeEnabled();
    expect(screen.queryByRole("spinbutton", { name: new RegExp(other) })).toBeNull();
    fireEvent.change(level, { target: { value: "61" } });
    click(`Save · ${label}`);
    expect(state.values[key]).toBe(61);
  });
}

it("starts RX backup when TX loses AUX and keeps the RX deadline when TX reconnects", () => {
  const both = initial({
    values: { txMain: true, rxMain: true, backupEnabled: true },
    connections: { link: false },
    faults: { pa: true, rxRf: true },
  });
  const tick = (s: State, ms: number) => transition(s, { type: "tick", source: "system", ms });
  const txAux = (s: State, value: boolean) =>
    transition(s, { type: "connect", source: "rear", key: "aux", end: "tx", value });
  expect(both.backupUnit).toBe("tx");
  const rx = txAux(tick(both, 200), false);
  expect(rx.backupUnit).toBe("rx");
  const restored = txAux(tick(rx, 300), true);
  expect(restored.backupUnit).toBe("rx");
  expect(snapshot(tick(restored, 199)).backup).toBe(false);
  expect(snapshot(tick(restored, 200)).backup).toBe(true);
});

it.each([
  ["RA-7203", false],
  ["PSU-7006", false],
  ["TA-7650", true],
] as const)("diagram keeps removed %s out of MDT without redirecting to another node", (model, removeAll) => {
  render(<VhfSimulator lang="en" initialPanel="mdt" />);
  click("Tree view");
  if (removeAll) {
    for (const button of screen.getAllByRole("button", { name: /^Remove / })) fireEvent.click(button);
  } else click(`Remove ${model}`);

  const shortcut = (desk: string) => {
    click("Block diagram");
    const diagram = within(screen.getByRole("region", { name: "VHF block diagram" }));
    fireEvent.click(diagram.getByRole("button", { name: model }));
    fireEvent.click(diagram.getByRole("button", { name: desk }));
  };
  shortcut("RCMS");
  expect(screen.getByText(`RCMS / TST / ${model}`)).toBeVisible();
  shortcut("MDT");
  expect(screen.queryByRole("region", { name: "Device" })).toBeNull();
  const tree = within(screen.getByRole("region", { name: "Node tree" }));
  expect(tree.queryByRole("button", { pressed: true })).toBeNull();
  if (removeAll) expect(tree.getAllByRole("button", { name: /^Add / })).toHaveLength(4);
  click(`Add ${model}`);
  expect(screen.getByText(`MDT / TST / ${model}`)).toBeVisible();
});
