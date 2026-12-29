import { act, render, fireEvent, screen, within } from "@testing-library/react";
import { it, expect, vi } from "vitest";
import { VhfSimulator } from "@/modules/operations/vhf/VhfSimulator";
import { initial, type State } from "@/modules/operations/vhf/engine";

const btn = (name: string | RegExp) => screen.getByRole("button", { name });
const rx = () => screen.getByRole("region", { name: "RECEIVER RA-7203" });
function start(seed = initial()) {
  let state = seed;
  render(
    <VhfSimulator
      training
      initialState={seed}
      lang="en"
      onState={(s: State) => {
        state = s;
      }}
    />,
  );
  return () => state;
}

it("uses the faceplate to move closer without changing RX settings or giving away the diagnosis", () => {
  const read = start();
  expect(screen.queryByText(/^SQ (OPEN|CLOSED)$/)).toBeNull();
  expect(screen.queryByText(/^BITE \d+$/)).toBeNull();
  expect(screen.queryByText(/^OUT [\d.]+ W$/)).toBeNull();
  expect(screen.queryByText("Controls")).toBeNull();
  fireEvent.click(btn(/^RX B\b/));
  expect(rx()).toHaveTextContent("192.0.2.");
  fireEvent.click(within(rx()).getByRole("button", { name: "RA-7203" }));
  expect(rx()).toHaveTextContent("192.0.2.");
  expect(screen.queryByRole("button", { name: /TX PTT/ })).toBeNull();
  fireEvent.click(btn("Rack"));
  expect(rx()).toHaveTextContent("192.0.2.");
  expect(read().events).toHaveLength(0);
});

it("turns the RX encoder across twelve o’clock, without adding keys or pressing it on release", () => {
  const read = start();
  const knob = btn(/^RX Scroll\/Select/);
  Object.defineProperty(knob, "getBoundingClientRect", {
    value: () => new DOMRect(0, 0, 100, 100),
  });
  const pointer = { pointerId: 1, button: 0, pointerType: "touch" };
  fireEvent.pointerDown(knob, { ...pointer, clientX: 50, clientY: 6 });
  fireEvent.pointerMove(knob, { ...pointer, clientX: 94, clientY: 50 });
  fireEvent.pointerUp(knob, pointer);
  fireEvent.click(knob, { detail: 1 });
  expect(read().values.speakerVolume).toBe(55);
  expect(within(rx()).queryByRole("button", { name: /^RX C?CW/ })).toBeNull();
  fireEvent.pointerDown(knob, { ...pointer, clientX: 94, clientY: 50 });
  fireEvent.pointerMove(knob, { ...pointer, clientX: 50, clientY: 6 });
  expect(read().values.speakerVolume).toBe(50);
  fireEvent.pointerCancel(knob, pointer);
  fireEvent.pointerMove(knob, { ...pointer, clientX: 94, clientY: 50 });
  expect(read().values.speakerVolume).toBe(50);
  fireEvent.wheel(knob, { deltaY: -30 });
  expect(read().values.speakerVolume).toBe(51);
});

it("keeps the RX screen through other viewpoints and returns to it without dispatching a command", () => {
  const read = start();
  fireEvent.click(btn(/^RX A\b/));
  expect(rx()).toHaveTextContent("Radio control");
  fireEvent.click(btn("TA-7650"));
  fireEvent.click(btn("Rack"));
  expect(rx()).toHaveTextContent("Radio control");
  fireEvent.click(btn("Rear panel"));
  expect(screen.queryByRole("region", { name: /RECEIVER RA-7203/ })).toBeNull();
  fireEvent.click(btn("Front panel"));
  expect(rx()).toHaveTextContent("Radio control");
  expect(read().events).toHaveLength(0);
});
it("releases a held test key before looking away from TX", () => {
  const read = start();
  fireEvent.pointerDown(btn(/^TX PTT/), { button: 0, pointerId: 8 });
  expect(read().held.front).toBeDefined();
  fireEvent.click(btn("RA-7203"));
  expect(read().held.front).toBeUndefined();
  expect(
    read().events.filter((e) => e.command.type === "release"),
  ).toHaveLength(1);
});

it("offers a local RX drill without the site controls or any visible solution, separate from the station", () => {
  render(<VhfSimulator lang="en" />);
  const power = btn(/^RX ON\/OFF/);
  fireEvent.click(btn("RA-7203"));
  fireEvent.click(btn("Practise on receiver"));
  expect(screen.queryByText("Simulation settings")).toBeNull();
  expect(screen.queryByText("RCMS / MDT")).toBeNull();
  expect(screen.queryByText("RRC / VCS")).toBeNull();
  expect(screen.queryByText("Block diagram")).toBeNull();
  expect(screen.queryByText(/RSSI|dBµV|SOLVED/)).toBeNull();
  expect(btn("Enable audio")).toBeInTheDocument();
  expect(screen.queryByRole("combobox")).toBeNull();
  expect(screen.queryByRole("button", { name: /TX PTT/ })).toBeNull();
  vi.useFakeTimers();
  try {
    fireEvent.click(btn("Check reception"));
    expect(btn("Checking reception…")).toBeDisabled();
    act(() => vi.advanceTimersByTime(3600));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Reception not restored",
    );
  } finally {
    vi.useRealTimers();
  }
  fireEvent.click(btn("Return to rack"));
  expect(power).toBe(btn(/^RX ON\/OFF/));
});

it("runs the RF check on the receiver, rejects bypassing SQ and requires the second repair at the speaker", async () => {
  const { receiver, checkReception } =
    await import("@/modules/operations/vhf/receiverExercise");
  const { transition, snapshot } =
    await import("@/modules/operations/vhf/engine");
  const set = (
    s: State,
    key: string,
    value: number | boolean,
    source: "front" | "mdt" = "front",
  ) => transition(s, { type: "set", key, value, source, unit: "rx" });
  const a = receiver(0),
    b = receiver(1);
  expect(snapshot(a).speaker).toBe(false);
  expect(snapshot(b).speaker).toBe(false);
  expect(checkReception(a, 0)).toBe(false);
  expect(checkReception(set(a, "squelch", false), 0)).toBe(false);
  expect(checkReception(set(a, "rssiThreshold", 10, "mdt"), 0)).toBe(false);
  expect(checkReception(set(a, "rssiThreshold", 16), 0)).toBe(false);
  expect(checkReception(set(a, "rssiThreshold", 10), 0)).toBe(true);
  expect(checkReception(set(b, "rssiThreshold", 8), 1)).toBe(false);
  expect(checkReception(set(b, "speakerVolume", 30), 1)).toBe(true);
  expect(
    checkReception(set(set(b, "speakerVolume", 30), "squelch", false), 1),
  ).toBe(false);
});

it("lets a learner enter directly, return to all units and cannot open a drill in a scored run", () => {
  const mounted = render(<VhfSimulator lang="en" />);
  fireEvent.click(btn("Practise on receiver"));
  fireEvent.click(btn("Return to rack"));
  expect(btn(/^TX PTT/)).toBeEnabled();
  mounted.unmount();
  start();
  fireEvent.click(btn("RA-7203"));
  expect(
    screen.queryByRole("button", { name: "Practise on receiver" }),
  ).toBeNull();
});

it("brings the receiver back into view for observing the SQ lamp during the test", () => {
  const scroll = vi.fn();
  render(<VhfSimulator lang="en" />);
  fireEvent.click(btn("Practise on receiver"));
  const face = rx().closest("fieldset")!;
  Object.defineProperty(face, "scrollIntoView", { value: scroll });
  Object.defineProperty(face, "getBoundingClientRect", {
    value: () => new DOMRect(0, -480, 300, 560),
  });
  fireEvent.click(btn("Check reception"));
  expect(scroll).toHaveBeenCalledWith({ block: "center", behavior: "instant" });
});

it("leaves RX unchanged on a short power tap without printing engine diagnostics on the bezel", () => {
  const read = start();
  const power = btn(/^RX ON\/OFF/);
  fireEvent.keyDown(power, { key: " " });
  fireEvent.keyUp(power, { key: " " });
  expect(read().events.at(-1)?.reason).toBe("hold-2s");
  expect(rx()).not.toHaveTextContent(/hold-2s|Rejected/);
  expect(rx()).toHaveTextContent("118.000");
});

it.each([10, 50, 90])(
  "uses horizontal mouse travel on the whole RX dial at y=%i without selecting on release",
  (y) => {
    const read = start();
    const knob = btn(/^RX Scroll\/Select/);
    Object.defineProperty(knob, "getBoundingClientRect", {
      value: () => new DOMRect(0, 0, 100, 100),
    });
    const pointer = { pointerId: 12, pointerType: "mouse", button: 0 };
    const move = (x: number, dy: number) =>
      fireEvent.pointerMove(knob, { ...pointer, clientX: x, clientY: y + dy });
    fireEvent.pointerDown(knob, { ...pointer, clientX: 50, clientY: y });
    move(50, 25);
    expect(read().values.speakerVolume).toBe(50);
    move(86, 25);
    expect(read().values.speakerVolume).toBe(53);
    expect(knob.firstElementChild).toHaveStyle({ transform: "rotate(54deg)" });
    move(-10, -20);
    expect(read().values.speakerVolume).toBe(45);
    expect(knob.firstElementChild).toHaveStyle({ transform: "rotate(-90deg)" });
    fireEvent.pointerUp(knob, pointer);
    fireEvent.click(knob, { detail: 1 });
    move(120, 0);
    expect(read().values.speakerVolume).toBe(45);
    expect(rx()).not.toHaveTextContent("RCL");
    fireEvent.pointerDown(knob, { ...pointer, clientX: 50, clientY: y });
    fireEvent.pointerUp(knob, pointer);
    fireEvent.click(knob, { detail: 1 });
    expect(rx()).toHaveTextContent("RCL");
  },
);

it("ignores a vertical or sub-step drag instead of opening Recall on mouseup", () => {
  const read = start();
  const knob = btn(/^RX Scroll\/Select/);
  const mouse = { pointerType: "mouse", pointerId: 7, button: 0 };
  for (const [clientX, clientY] of [
    [0, 48],
    [9, 0],
  ]) {
    fireEvent.pointerDown(knob, { ...mouse, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(knob, { ...mouse, clientX, clientY });
    fireEvent.pointerUp(knob, mouse);
    fireEvent.click(knob, { detail: 1 });
    expect(read().values.speakerVolume).toBe(50);
    expect(rx()).not.toHaveTextContent("RCL");
  }
});
