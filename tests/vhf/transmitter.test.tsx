import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { VhfSimulator } from "@/modules/operations/vhf/VhfSimulator";
import { initial } from "@/modules/operations/vhf/engine";
const tx = () =>
  within(screen.getByRole("region", { name: "TRANSMITTER TA-7650" }));
const knob = () => tx().getByRole("button", { name: /TX Scroll/ });
const lcd = () => tx().getByRole("group", { name: "TX display" });
const key = (letter: string) =>
  fireEvent.click(
    tx().getByRole("button", { name: new RegExp(`^TX ${letter} ·`) }),
  );
const light = (name: string) =>
  tx()
    .getByRole("img", { name: new RegExp(`^${name} ·`) })
    .getAttribute("data-light");
function mount(seed = initial()) {
  let current = seed;
  render(
    <VhfSimulator
      lang="en"
      initialState={seed}
      onState={(s) => {
        current = s;
      }}
    />,
  );
  return () => current;
}
it("renders five blank contact faces, a push dial and socket, six lamps, with no external shortcuts", () => {
  mount();
  fireEvent.click(screen.getByRole("button", { name: "TA-7650" }));
  expect(tx().getAllByRole("img")).toHaveLength(6);
  expect(tx().getAllByRole("button")).toHaveLength(8);
  for (const k of ["A", "B", "C"])
    expect(
      tx().getByRole("button", { name: new RegExp(`^TX ${k} ·`) }),
    ).toHaveTextContent(/^$/);
  expect(lcd()).toHaveTextContent("118.000");
  expect(lcd()).not.toHaveTextContent("SQ");
  key("A");
  expect(tx().queryByRole("button", { name: /TX Back/ })).toBeNull();
  expect(lcd().querySelector("[aria-current=true]")).toHaveTextContent("...");
  key("B");
  key("B");
  key("C");
  expect(lcd()).toHaveTextContent("Tx config");
});
it("keeps the carrier unchanged until RCL, turns horizontally anywhere on the knob, and does not toggle PTT", () => {
  const read = mount();
  key("B");
  for (const addr of ["192.0.2.10", "198.51.100.10", "DGW"])
    expect(lcd()).toHaveTextContent(addr);
  key("C");
  const dial = knob();
  fireEvent.click(dial);
  const pointer = {
    button: 0,
    pointerType: "mouse",
    pointerId: 3,
    clientX: 42,
    clientY: 80,
  };
  fireEvent.pointerDown(dial, pointer);
  fireEvent.pointerMove(dial, { ...pointer, clientX: 54, clientY: 104 });
  fireEvent.pointerUp(dial, pointer);
  fireEvent.click(dial, { detail: 1 });
  expect(lcd()).toHaveTextContent("118.025");
  expect(lcd()).toHaveTextContent("RCL");
  expect(read().values.txFrequency).toBe(118000);
  key("C");
  expect(read().values.txFrequency).toBe(118025);
  expect(light("OUT")).toBe("off");
  const ptt = tx().getByRole("button", { name: /TX PTT/ });
  fireEvent.pointerDown(ptt, pointer);
  expect(light("OUT")).toBe("yellow");
  fireEvent.pointerCancel(ptt, pointer);
  expect(light("OUT")).toBe("off");
  fireEvent.wheel(dial, { deltaY: -50 });
  expect(tx().getByRole("meter")).toHaveAttribute(
    "aria-valuenow",
    String(read().values.txVolume),
  );
});
it("never reports OUT in standby and does not print an engine error on metal", () => {
  mount(initial({ values: { txStandby: true } }));
  const ptt = tx().getByRole("button", { name: /TX PTT/ });
  fireEvent.keyDown(ptt, { key: " " });
  expect(light("STBY")).toBe("yellow");
  expect(light("OUT")).toBe("off");
  expect(tx().queryByText(/Rejected/)).toBeNull();
  fireEvent.keyUp(ptt, { key: " " });
});

const click = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));
function item(label: string) {
  for (let n = 0; n < 24; n++) {
    const selected = lcd().querySelector("[aria-current=true]");
    if (selected?.textContent === label) {
      key("C");
      return;
    }
    key("B");
  }
  throw Error(`${label} missing: ${lcd().textContent}`);
}
it("isolates local TX practice and verifies recall, actual PTT output, release and fault inspection via BITE", () => {
  render(<VhfSimulator lang="en" />);
  click("Practise on transmitter");
  expect(screen.queryByText("RCMS / MDT")).toBeNull();
  expect(screen.queryByText("Simulation settings")).toBeNull();
  expect(screen.queryByRole("button", { name: /RX Scroll/ })).toBeNull();
  expect(tx().getAllByRole("button")).toHaveLength(7);
  const check = () => click("Check attempt");
  check();
  expect(screen.queryByRole("button", { name: "Next exercise" })).toBeNull();
  const ptt = tx().getByRole("button", { name: /TX PTT/ });
  fireEvent.click(knob());
  fireEvent.keyDown(knob(), { key: "ArrowRight" });
  key("C");
  expect(lcd()).toHaveTextContent("118.025");
  fireEvent.keyDown(ptt, { key: " " });
  expect(light("OUT")).toBe("yellow");
  expect(screen.getByRole("button", { name: "Check attempt" })).toBeDisabled();
  fireEvent.keyUp(ptt, { key: " " });
  expect(light("OUT")).toBe("off");
  check();
  click("Next exercise");
  expect(light("LOW")).toBe("yellow");
  expect(light("SWR")).toBe("red");
  expect(light("AL")).toBe("red");
  expect(lcd()).not.toHaveTextContent("High SWR");
  check();
  expect(screen.queryByRole("button", { name: "Next exercise" })).toBeNull();
  key("A");
  item("Bite system");
  item("Alarms");
  item("PA");
  expect(lcd()).toHaveTextContent("High SWR");
  expect(lcd()).not.toHaveTextContent("ACK");
  key("C");
  check();
  expect(screen.getByRole("alert")).toHaveTextContent("Not complete");
  click("TST · Acknowledge · High SWR");
  expect(light("AL")).toBe("red");
  expect(light("SWR")).toBe("red");
  check();
  click("Return to rack");
  expect(light("SWR")).toBe("off");
  expect(lcd()).toHaveTextContent("118.000");
});
it("does not offer practice inside another exercise or an exam", () => {
  mount();
  expect(
    screen.queryByRole("button", { name: "Practise on transmitter" }),
  ).toBeNull();
});

it("rejects a wrong-channel test and disallows PTT before acknowledging an alarm", () => {
  render(<VhfSimulator lang="en" />);
  click("Practise on transmitter");
  function transmit() {
    const ptt = tx().getByRole("button", { name: /TX PTT/ });
    fireEvent.keyDown(ptt, { key: " " });
    fireEvent.keyUp(ptt, { key: " " });
  }
  transmit();
  fireEvent.click(knob());
  fireEvent.keyDown(knob(), { key: "ArrowRight" });
  key("C");
  click("Check attempt");
  expect(screen.getByRole("alert")).toHaveTextContent("Not complete");
  transmit();
  click("Check attempt");
  click("Next exercise");
  transmit();
  key("A");
  item("Bite system");
  item("Alarms");
  item("PA");
  key("C");
  click("TST · Acknowledge · High SWR");
  click("Check attempt");
  expect(screen.getByRole("alert")).toHaveTextContent("Not complete");
  click("Restart");
  expect(light("AL")).toBe("red");
  expect(lcd()).toHaveTextContent("Menu");
});
it("does not claim AC monitoring on an unplugged PSU bus; shows both LANs at once", () => {
  mount(initial({ connections: { rem: false } }));
  expect(lcd()).not.toHaveTextContent("AC");
  expect(lcd()).toHaveTextContent("118.000");
  key("B");
  expect(lcd()).toHaveTextContent("IP1: 192.0.2.10");
  expect(lcd()).toHaveTextContent("IP2: 198.51.100.10");
});
it("returns to the rack with no key held when entering transmitter practice during PTT", () => {
  render(<VhfSimulator lang="en" />);
  const ptt = tx().getByRole("button", { name: /TX PTT/ });
  fireEvent.pointerDown(ptt, { pointerId: 17, button: 0 });
  expect(light("OUT")).toBe("yellow");
  click("Practise on transmitter");
  click("Return to rack");
  expect(light("OUT")).toBe("off");
});
