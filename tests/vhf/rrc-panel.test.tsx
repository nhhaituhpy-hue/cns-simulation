import { gradeScenario, samples, startScenario, step } from "@/modules/operations/vhf/scenario";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { VhfSimulator } from "@/modules/operations/vhf/VhfSimulator";
import {
  initial,
  snapshot,
  transition,
  type Command,
} from "@/modules/operations/vhf/engine";
import { Remote } from "@/modules/operations/vhf/Remote";
const btn = (name: string | RegExp) => screen.getByRole("button", { name });
const click = (name: string | RegExp) => fireEvent.click(btn(name));
const down = () =>
  fireEvent.pointerDown(btn(/^PTT/), { button: 0, pointerId: 9 });
const up = () => fireEvent.pointerUp(window, { pointerId: 9 });
function mount(start = initial()) {
  let state = start;
  const send = (cmd: Command) => {
    state = transition(state, cmd);
  };
  const panel = () => (
    <Remote
      mode="rrc"
      lang="en"
      state={state}
      view={snapshot(state)}
      send={send}
    />
  );
  const { rerender } = render(panel());
  return {
    get: () => state,
    update: (c?: Command) => {
      if (c) send(c);
      rerender(panel());
    },
  };
}
it("starts listening, requires Tx selection, distinguishes contact, carrier and sidetone, releases on deselection", () => {
  const { get, update } = mount(initial({ values: { rfDelay: 100 } }));
  expect(btn("Rx")).toHaveAttribute("aria-pressed", "true");
  expect(btn("Tx")).toHaveAttribute("aria-pressed", "false");
  expect(btn(/^PTT/)).toBeDisabled();
  click("Tx");
  down();
  update();
  expect(btn(/^PTT/)).toHaveAttribute("aria-pressed", "true");
  expect(snapshot(get()).keyed).toBe(false);
  update({ type: "tick", source: "system", ms: 150 });
  expect(snapshot(get())).toMatchObject({ keyed: true, sidetone: true });
  expect(screen.getByText("OUT")).toHaveAttribute("data-on", "true");
  click("Tx");
  update();
  up();
  expect(get().held.rrc).toBeUndefined();
  expect(get().events.filter((e) => e.command.type === "release")).toHaveLength(
    1,
  );
});
it("opens radio options for CH recall and direct entry without keying on Tx selection", () => {
  const { get, update } = mount();
  click("Tx");
  expect(get().events).toHaveLength(0);
  click("Radio options");
  expect(btn(/^PTT/)).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Channel"), {
    target: { value: "2" },
  });
  click("Recall");
  update();
  expect(get().values).toMatchObject({
    txFrequency: 118025,
    rxFrequency: 118025,
  });
  click("Rx only");
  fireEvent.change(screen.getByLabelText("Frequency (MHz)"), {
    target: { value: "118.010" },
  });
  click(/^Save · Frequency/);
  update();
  expect(get().values).toMatchObject({
    txFrequency: 118025,
    rxFrequency: 118010,
  });
  click("Close");
  expect(btn(/^PTT/)).toBeEnabled();
});
it("Panel7 uses a separate radio tile, two local levels, and a physical PTT; switching seats releases TX", () => {
  let state = initial();
  render(
    <VhfSimulator
      lang="en"
      initialState={state}
      onState={(s) => {
        state = s;
      }}
    />,
  );
  click("VCS");
  const panel = within(screen.getByRole("region", { name: "VCS · Panel7" }));
  expect(panel.queryByRole("button", { name: "Tx" })).toBeNull();
  expect(btn(/^PTT/)).toBeDisabled();
  click("TST · Tx");
  down();
  expect(snapshot(state)).toMatchObject({ keyed: true, sidetone: true });
  up();
  fireEvent.change(panel.getByRole("slider", { name: "Speaker level" }), {
    target: { value: "75" },
  });
  expect(panel.getByRole("slider", { name: "Sidetone level" })).toHaveValue(
    "50",
  );
  expect(state.values.voipVolume).toBe(50);
  down();
  click("RRC");
  expect(snapshot(state).keyed).toBe(false);
  expect(btn(/^PTT/)).toBeDisabled();
});
it("disarms after a lost session without resuming RF, and never keys from an offline stale selection", () => {
  const { get, update } = mount();
  click("Tx");
  down();
  update();
  expect(snapshot(get()).keyed).toBe(true);
  const sip = (value: boolean) =>
    update({ type: "fault", key: "sip", source: "trainer", value });
  sip(true);
  up();
  expect(btn("Tx")).toHaveAttribute("aria-pressed", "false");
  expect(screen.queryByText(/118.000/)).toBeNull();
  sip(false);
  update({ type: "tick", source: "system", ms: 3000 });
  expect(btn(/^PTT/)).toBeDisabled();
  expect(get().events.filter((e) => e.reason === "not-held")).toHaveLength(0);
});
it("volume and Rx selection change only the position, SQ changes the receiver", () => {
  const { get, update } = mount();
  click("Volume up");
  click("Rx");
  click("Mute speaker");
  expect(get().events).toHaveLength(0);
  expect(screen.getByText("55%")).toBeVisible();
  click(/^Squelch/);
  update();
  expect(get().values.squelch).toBe(false);
});
it("RRC exercise requires a paired recall and actual RF, not just a remembered channel or early release", () => {
  render(<VhfSimulator lang="en" />);
  click("RRC");
  click("Practise RRC");
  expect(screen.queryByText("Simulation settings")).toBeNull();
  click("Radio options");
  fireEvent.change(screen.getByLabelText("Channel"), {
    target: { value: "2" },
  });
  click("Recall");
  click("Close");
  click("Tx");
  down();
  up();
  click("Check attempt");
  expect(screen.getByRole("alert")).toHaveTextContent("Not complete");
});
it("VCS task needs SQ enabled with LAN1 down and a successful PTT and release", () => {
  render(<VhfSimulator lang="en" />);
  click("VCS");
  click("Practise VCS");
  click("Voice connection details");
  expect(screen.getByText("DOWN")).toBeVisible();
  click("Home");
  click("TST · Tx");
  down();
  up();
  click("Check attempt");
  expect(screen.getByRole("alert")).toBeVisible();
  click(/^Squelch/);
  down();
  up();
  click("Check attempt");
  expect(screen.getByText("Complete.")).toBeVisible();
  click("Return to rack");
  click("VCS");
  expect(btn(/^PTT/)).toBeDisabled();
});
it("relative knob movement is horizontal, clamps and reverses without a jump", () => {
  render(<VhfSimulator lang="en" initialPanel="vcs" />);
  const dial = screen.getByRole("slider", { name: "Speaker level" });
  fireEvent.pointerDown(dial, { pointerId: 4, button: 0, clientX: 75 });
  fireEvent.pointerMove(dial, { pointerId: 4, clientX: 75, clientY: 12 });
  expect(dial).toHaveValue("50");
  fireEvent.pointerMove(dial, { pointerId: 4, clientX: 205 });
  expect(dial).toHaveValue("100");
  fireEvent.pointerMove(dial, { pointerId: 4, clientX: 185 });
  expect(Number((dial as HTMLInputElement).value)).toBeLessThan(100);
  fireEvent.pointerUp(dial, { pointerId: 4 });
  expect(screen.getByRole("slider", { name: "Sidetone level" })).toHaveValue(
    "50",
  );
});
it("rejects the wrong radio after tx-only recall, then accepts a paired recall after the RF delay", async () => {
  render(<VhfSimulator lang="en" />);
  click("RRC");
  click("Practise RRC");
  click("Radio options");
  click("Tx only");
  fireEvent.change(screen.getByLabelText("Channel"), {
    target: { value: "2" },
  });
  click("Recall");
  click("Close");
  click("Tx");
  down();
  await screen.findByText("OUT", { selector: "[data-on=true]" });
  up();
  click("Check attempt");
  expect(screen.getByRole("alert")).toBeVisible();
  click("Radio options");
  click("TRx");
  click("Recall");
  click("Close");
  down();
  await screen.findByText("OUT", { selector: "[data-on=true]" });
  up();
  click("Check attempt");
  expect(screen.getByText("Complete.")).toBeVisible();
});
it("cannot keep a live contact when the enclosing training session locks", () => {
  let state = initial();
  const props = {
    lang: "en" as const,
    initialPanel: "rrc" as const,
    initialState: state,
    training: true,
    onState: (s: ReturnType<typeof initial>) => {
      state = s;
    },
  };
  const { rerender } = render(<VhfSimulator {...props} />);
  click("Tx");
  down();
  expect(snapshot(state).keyed).toBe(true);
  rerender(<VhfSimulator {...props} disabled />);
  up();
  rerender(<VhfSimulator {...props} />);
  expect(snapshot(state).keyed).toBe(false);
  expect(btn(/^PTT/)).toBeDisabled();
});
it("keeps terminal OUT when a competing local input arrives later, but not when local PTT wins", () => {
  const { update } = mount();
  click("Tx");
  down();
  update();
  update({ source: "front", type: "press", unit: "tx" });
  expect(screen.getByText("OUT")).toHaveAttribute("data-on", "true");
  up();
  update();
  down();
  update();
  expect(screen.getByText("OUT")).toHaveAttribute("data-on", "false");
});

it.each(["rrc", "vcs"] as const)("uses the assigned %s console for press and release evidence", (mode) => {
  const exercise = { ...samples[2], allowedPanels: [mode], steps: [step("press", "rrc"), step("release", "rrc")] };
  let state = startScenario(exercise, crypto.randomUUID());
  render(<VhfSimulator training initialPanel="diagram" initialState={state} lang="en" onState={(s) => { state = s; }} />);
  expect(btn(mode.toUpperCase())).toHaveAttribute("aria-pressed", "true");
  expect(screen.queryByRole("button", { name: mode === "rrc" ? "VCS" : "RRC" })).toBeNull();
  click(mode === "rrc" ? "Tx" : "TST · Tx");
  down();
  up();
  expect(state.events.map((e) => e.command.operatorPanel)).toEqual([mode, mode]);
  expect(gradeScenario(exercise, state).solved).toBe(true);
});
