import { expect, it } from "vitest";
import {
  initial,
  replayEvents,
  snapshot,
  transition,
  type State,
} from "@/modules/operations/vhf/engine";
const plug = (
  s: State,
  key: string,
  end: "tx" | "rx" | "psu",
  value: boolean,
) => transition(s, { source: "rear", type: "connect", end, key, value });
it.each([
  ["link", "rx"],
  ["txDc", "psu"],
  ["rem", "psu"],
  ["rxAnt", "rx"],
] as const)(
  "remembers both ends of %s across serialization and replay",
  (key, other) => {
    const start = initial({ values: { sharedAntenna: true } });
    const a = plug(start, key, "tx", false);
    expect(a.connections[key]).toBe(false);
    const b = plug(a, key, other, false);
    const c = plug(b, key, "tx", true);
    expect(c.connections[key]).toBe(false);
    expect(start.connections[key]).toBe(true);
    const restored = replayEvents(
      start,
      JSON.parse(JSON.stringify(c.events)),
      0,
    )!;
    expect(restored).toEqual(c);
    expect(plug(restored, key, other, true).connections[key]).toBe(true);
    expect(c.connections[key]).toBe(false);
  },
);
it("routes LAN and AUX per radio but still replays whole-route legacy commands", () => {
  const start = initial({
    values: { dualLan: true },
    faults: { standbyTx: true, standbyRx: true },
  });
  const a = plug(plug(start, "lan1", "tx", false), "lan2", "tx", false);
  expect(snapshot(a)).toMatchObject({ txNet: false, rxNet: true, rcms: false });
  const b = plug(a, "aux", "rx", false);
  expect(snapshot(b)).toMatchObject({ txStandby: true, rxStandby: false });
  const c = transition(b, {
    type: "connect",
    source: "rear",
    key: "lan1",
    value: true,
  });
  expect(snapshot(c)).toMatchObject({ txNet: true, rxNet: true });
  expect(replayEvents(start, c.events, c.now)).toEqual(c);
});
import { fireEvent, render, screen } from "@testing-library/react";
import { VhfSimulator } from "@/modules/operations/vhf/VhfSimulator";
const btn = (name: string) => screen.getByRole("button", { name });
const hit = (name: string) => fireEvent.click(btn(name));
it("leaves the far plug seated across panel changes, and requires selecting the right loose end", () => {
  let s = initial();
  render(
    <VhfSimulator
      lang="en"
      initialState={s}
      initialPanel="rear"
      onState={(v) => {
        s = v;
      }}
    />,
  );
  hit("TX RX");
  expect(btn("RX REM")).toHaveAttribute("aria-pressed", "true");
  expect(s.connections.link).toBe(false);
  hit("Front panel");
  hit("Rear panel");
  expect(btn("TX RX")).toHaveAttribute("aria-pressed", "false");
  hit("TX REM");
  hit("Loose plug · TX RX");
  hit("TX REM");
  expect(s.connections.rem).toBe(false);
  expect(s.connections.link).toBe(false);
  hit("TX RX");
  expect(s.connections.link).toBe(true);
  expect(snapshot(s).psuBite).toBe(false);
  hit("TX REM");
  expect(s.connections.rem).toBe(false);
  hit("Loose plug · TX REM");
  hit("TX REM");
  expect(snapshot(s).psuBite).toBe(true);
});
it("traces each actual interconnect and exposes one dangling end after unplugging", () => {
  const { container } = render(<VhfSimulator lang="en" initialPanel="rear" />);
  const cord = (k: string) => container.querySelector(`[data-cable="${k}"]`);
  expect(cord("link")).toHaveAttribute("data-seated", "2");
  expect(cord("rem")).toHaveAttribute("data-seated", "2");
  expect(cord("txDc")).toHaveAttribute("data-seated", "2");
  expect(cord("rxAnt")).toBeNull();
  hit("PSU DC OUTPUT");
  expect(cord("txDc")).toHaveAttribute("data-seated", "1");
  expect(btn("TX DC IN")).toHaveAttribute("aria-pressed", "true");
  hit("TX DC IN");
  expect(cord("txDc")).toBeNull();
  hit("Loose plug · TX DC IN");
  hit("TX DC IN");
  expect(cord("txDc")).toHaveAttribute("data-seated", "1");
});
it("isolates a rear-only restoration exercise, demands both ends and preserves the running rack", () => {
  render(<VhfSimulator lang="en" />);
  hit("Rear panel");
  hit("Practise wiring");
  expect(screen.queryByText("Simulation settings")).toBeNull();
  expect(btn("TX REM")).toHaveAttribute("aria-pressed", "false");
  expect(btn("PSU REM1")).toHaveAttribute("aria-pressed", "false");
  hit("Check attempt");
  expect(screen.queryByText("Next exercise")).toBeNull();
  hit("Loose plug · Blue · B");
  hit("TX REM");
  hit("Check attempt");
  expect(screen.queryByText("Next exercise")).toBeNull();
  hit("Loose plug · Blue · A");
  hit("PSU REM1");
  hit("Check attempt");
  hit("Next exercise");
  expect(btn("TX RX")).toHaveAttribute("aria-pressed", "false");
  hit("Loose plug · Orange · B");
  hit("TX RX");
  hit("Check attempt");
  expect(screen.getByText("Complete.")).toBeVisible();
  hit("Return to rack");
  expect(btn("TX RX")).toHaveAttribute("aria-pressed", "true");
});
it("can pick up a hanging end directly and cancel or reseat with no changes to the other end", () => {
  const { container } = render(<VhfSimulator lang="en" initialPanel="rear" />);
  hit("RX REM");
  const plug = container.querySelector('[data-cable="link"] [data-loose]')!;
  expect(plug).not.toBeNull();
  fireEvent.click(plug);
  expect(btn("Loose plug · RX REM")).toHaveAttribute("aria-pressed", "true");
  fireEvent.keyDown(btn("RX REM"), { key: "Escape" });
  hit("RX REM");
  expect(btn("RX REM")).toHaveAttribute("aria-pressed", "false");
  fireEvent.click(plug);
  hit("RX REM");
  expect(btn("RX REM")).toHaveAttribute("aria-pressed", "true");
});
import {
  gradeScenario,
  samples,
  startScenario,
} from "@/modules/operations/vhf/scenario";
it("gives no LAN restoration credit for just one drop and accepts legacy complete-link evidence", () => {
  const trial = samples.find((s) => s.id === "vhf-tst-lan")!;
  const start = startScenario(trial, "lan-test");
  const offline = transition(
    transition(start, { type: "press", source: "front" }),
    { type: "release", source: "front" },
  );
  const tick = (s: State) =>
    transition(s, { type: "tick", source: "system", ms: 3000 });
  const half = plug(offline, "lan1", "tx", true);
  expect(gradeScenario(trial, half).checks[2].passed).toBe(false);
  const both = plug(half, "lan1", "rx", true);
  expect(gradeScenario(trial, both).checks[2].passed).toBe(true);
  expect(
    gradeScenario(
      trial,
      tick(plug(plug(both, "lan2", "rx", true), "lan2", "tx", true)),
    ).solved,
  ).toBe(true);
  const legacy = tick(
    ["lan1", "lan2"].reduce(
      (s, key) =>
        transition(s, { type: "connect", key, value: true, source: "rear" }),
      offline,
    ),
  );
  expect(gradeScenario(trial, legacy).solved).toBe(true);
});
it("rejects impossible plugs and honours the same scenario lock on either end", () => {
  const start = initial({ allowed: ["link"] });
  for (const end of ["tx", "psu"] as const)
    expect(plug(start, "rem", end, false).events.at(-1)?.reason).toBe(
      "exercise-lock",
    );
  expect(plug(start, "link", "psu", false).events.at(-1)?.accepted).toBe(false);
  const a = plug(start, "link", "rx", false);
  expect(
    replayEvents(
      start,
      [{ ...a.events[0], command: { ...a.events[0].command, end: "psu" } }],
      0,
    ),
  ).toBeNull();
  expect(plug(initial(), "rxAnt", "tx", false).events.at(-1)?.accepted).toBe(
    false,
  );
});
it("does not print destination answers on the loose leads in practice", () => {
  render(<VhfSimulator lang="vi" />);
  hit("Mặt sau");
  hit("Thực hành đấu nối");
  const plugs = screen.getAllByRole("button", { name: /Đầu cáp rời/ });
  expect(plugs).toHaveLength(2);
  for (const e of plugs) {
    expect(e.textContent).not.toMatch(/TX|PSU|REM|RX/);
    expect(e.getAttribute("aria-label")).not.toMatch(/TX|PSU|REM|RX/);
  }
});
