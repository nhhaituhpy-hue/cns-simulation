import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { VsatSimulator } from "@/modules/operations/vsat/VsatSimulator";
import { snapshot, transition, type State } from "@/modules/operations/vsat/engine";
import {
  evidenceLimit,
  gradeScenario,
  makePayload,
  replayScenario,
  samples,
  startScenario,
} from "@/modules/operations/vsat/scenario";

const power = samples.find((d) => d.id === "vsat-tst-power")!;
const jack = "Connect AC IN · UPS → AC";
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function station(initialState: State, initialPanel: "rear" | "rack" | "nms" = "rear") {
  let state = initialState;
  render(
    <VsatSimulator
      training
      initialState={initialState}
      initialPanel={initialPanel}
      lang="en"
      onState={(next) => { state = next; }}
    />,
  );
  return () => state;
}

it("does not credit a CEL inspection for plugging in AC, even after restoring service", () => {
  vi.useFakeTimers();
  const current = station(startScenario(power, "power-run"));
  click(jack);
  act(() => { vi.advanceTimersByTime(3400); });
  click("Link");
  fireEvent.change(screen.getByLabelText("Routing"), { target: { value: "true" } });
  click("Apply");
  click("CEL / UHP");
  click("Control");
  click("Maintenance");
  click("Save");
  click("Confirm");
  click("Block diagram");
  expect(screen.getByLabelText("Object")).toHaveValue("cel");
  fireEvent.change(screen.getByLabelText("Object"), { target: { value: "lan" } });
  const replay = replayScenario(power, makePayload(current()), "power-run")!;
  expect(snapshot(replay).service).toBe(true);
  expect(gradeScenario(power, replay).score).toBeLessThan(100);
  expect(replay.events.filter((e) => e.command.type === "inspect").map((e) => e.command.key)).toEqual(["lan"]);
});

it("commits only the last available jack event across a batched training dispatch", () => {
  let before = startScenario(power, "limit-run");
  for (let i = 0; i < evidenceLimit - 1; i++) {
    before = transition(before, { source: "diagram", type: "inspect", key: "antenna" });
  }
  const current = station(before);
  const plug = screen.getByRole("button", { name: jack });
  act(() => {
    plug.click();
    plug.click();
  });
  expect(current().events).toHaveLength(evidenceLimit);
  expect(current().events.slice(0, -1)).toEqual(before.events);
  expect(current().events.at(-1)?.command).toEqual({
    source: "rear", type: "connect", key: "celPower", value: true,
  });
  click("Disconnect AC IN · UPS → AC");
  expect(current().connections.celPower).toBe(true);
  expect(replayScenario(power, makePayload(current()), "limit-run")).toEqual(current());
});

const backup = samples.find((d) => d.id === "vsat-tst-backup")!;
const failover = { ...backup, faults: { ...backup.faults, failover: true } };

it("locates the SCPC failover alarm on the diagram without inspecting the target on jump", () => {
  const current = station(startScenario(failover, "alarm-run"), "nms");
  click("View only");
  click("Alarms");
  click("Protection unavailable");
  expect(screen.getByLabelText("Object")).toHaveValue("switch");
  expect(screen.getByText("Protection unavailable")).toBeVisible();
  expect(current().events.map((e) => e.command.type)).toEqual(["access"]);
  click("Inspect · Switch");
  const replay = replayScenario(failover, makePayload(current()), "alarm-run")!;
  expect(replay.events.at(-1)?.command).toEqual({ type: "inspect", source: "diagram", key: "switch" });
});

it("locates the rack LAN SWITCH without adding it to the SCPC traffic path", () => {
  const current = station(startScenario(backup, "rack-run"), "rack");
  click(/LAN SWITCH/);
  expect(screen.getByLabelText("Object")).toHaveValue("switch");
  expect(current().events).toHaveLength(0);
  expect(screen.queryByRole("button", { name: "Switch" })).toBeNull();
  expect(snapshot(current()).paths.tx).not.toContain("switch");
  expect(snapshot(current()).paths.rx).not.toContain("switch");
  const diagram = within(screen.getByLabelText("VSAT block diagram"));
  fireEvent.click(diagram.getAllByRole("button", { name: "MP4100" })[0]);
  expect(current().events.at(-1)?.command).toEqual({ type: "inspect", source: "diagram", key: "mp" });
});
