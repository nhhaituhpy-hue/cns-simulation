import {
  fireEvent,
  render,
  screen,
  within,
  waitFor,
} from "@testing-library/react";
import { expect, it } from "vitest";
import { VhfSimulator } from "@/modules/operations/vhf/VhfSimulator";
import { initial, snapshot } from "@/modules/operations/vhf/engine";
const btn = (name: string) => screen.getByRole("button", { name });
const click = (name: string) => fireEvent.click(btn(name));
const front = () =>
  within(screen.getByRole("region", { name: "PSU PSU-7006" }));
const led = (name: string) =>
  front()
    .getByRole("img", { name: new RegExp("^" + name + " ·") })
    .getAttribute("data-light");
const lights = () => [led("AC"), led("ON")];
it("exposes the five PSU connectors on a separate rear plate, leaves the TX plug in place and retains real PSU lamps without the DC output cable", () => {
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
  expect(front().getAllByRole("img")).toHaveLength(2);
  expect(lights()).toEqual(["yellow", "green"]);
  click("Rear panel");
  const rear = within(
    screen.getByRole("region", { name: "PSU-7006 · Rear panel" }),
  );
  expect(rear.getAllByRole("button")).toHaveLength(5);
  expect(rear.getByText("GND")).toBeVisible();
  expect(rear.getByRole("img", { name: "ESD warning" })).toBeVisible();
  click("PSU DC OUTPUT");
  expect(btn("TX DC IN")).toHaveAttribute("aria-pressed", "true");
  expect(btn("PSU DC OUTPUT")).toHaveAttribute("aria-pressed","false");
  expect(snapshot(state)).toMatchObject({ psu: true, tx: false, rx: true });
  click("Front panel");
  expect(lights()).toEqual(["yellow", "green"]);
  click("Rear panel");
  click("PSU AC INPUT");
  click("Front panel");
  expect(lights()).toEqual(["off", "green"]);
  click("Rear panel");
  click("PSU DC INPUT");
  click("Front panel");
  expect(lights()).toEqual(["off", "off"]);
  expect(snapshot(state).rx).toBe(true);
});

it("checks uninterrupted transfer to DC, rejects a blackout followed by the same final state, and preserves the original rack", async () => {
  render(<VhfSimulator lang="en" />);
  click("Practise on power supply");
  expect(screen.queryByRole("button", { name: /TX PTT/ })).toBeNull();
  expect(front().queryByRole("button")).toBeNull();
  expect(lights()).toEqual(["yellow", "green"]);
  expect(btn("PSU DC INPUT")).toHaveAttribute("aria-pressed", "false");
  expect(btn("PSU REM1")).toHaveAttribute("aria-disabled", "true");
  click("PSU AC INPUT");
  expect(lights()).toEqual(["off", "off"]);
  click("PSU DC INPUT");
  expect(lights()).toEqual(["off", "green"]);
  expect(btn("Check attempt")).toBeDisabled();
  await waitFor(() => expect(btn("Check attempt")).toBeEnabled(), {
    timeout: 2200,
  });
  click("Check attempt");
  expect(screen.getByRole("alert")).toHaveTextContent("Not complete");
  click("Restart");
  click("PSU DC INPUT");
  expect(lights()).toEqual(["yellow", "green"]);
  click("PSU AC INPUT");
  expect(lights()).toEqual(["off", "green"]);
  click("Check attempt");
  expect(btn("Next exercise")).toBeEnabled();
  click("PSU AC INPUT");
  expect(screen.queryByRole("button", { name: "Next exercise" })).toBeNull();
  click("Return to rack");
  expect(lights()).toEqual(["yellow", "green"]);
});

it("requires a real outage, AC first, backup restored and TX ready in the second trial", async () => {
  render(<VhfSimulator lang="vi" />);
  click("Thực hành tại bộ nguồn");
  click("PSU DC INPUT");
  click("PSU AC INPUT");
  click("Kiểm tra");
  click("Bài tiếp theo");
  expect(lights()).toEqual(["off", "green"]);
  click("PSU AC INPUT");
  click("Kiểm tra");
  expect(screen.getByRole("alert")).toBeVisible();
  click("Làm lại");
  click("PSU DC INPUT");
  expect(lights()).toEqual(["off", "off"]);
  click("PSU AC INPUT");
  expect(lights()).toEqual(["yellow", "green"]);
  click("PSU DC INPUT");
  expect(btn("Kiểm tra")).toBeDisabled();
  await waitFor(() => expect(btn("Kiểm tra")).toBeEnabled(), { timeout: 2200 });
  click("Kiểm tra");
  expect(btn("Bài tiếp theo")).toBeVisible();
});

it("does not provide power practice or an alternate connector path inside a restricted exercise", () => {
  const state = initial({ allowed: ["ac"] });
  render(<VhfSimulator lang="en" initialState={state} />);
  expect(screen.queryByText("Practise on power supply")).toBeNull();
  click("Rear panel");
  expect(btn("PSU DC INPUT")).toHaveAttribute("aria-disabled", "true");
  click("PSU DC INPUT");
  expect(btn("PSU DC INPUT")).toHaveAttribute("aria-pressed", "true");
  click("PSU AC INPUT");
  click("Front panel");
  expect(lights()).toEqual(["off", "green"]);
});
it.each([
  [85, 19, "yellow", "green"],
  [264, 31.2, "yellow", "green"],
  [84, 19, "off", "green"],
  [265, 31.2, "off", "green"],
  [0, 18.9, "off", "off"],
  [0, 31.3, "off", "off"],
] as const)(
  "AC %i V, DC %f V: lamps follow the source not the TX alarm bus",
  (acVoltage, dcVoltage, ac, on) => {
    render(
      <VhfSimulator
        lang="en"
        initialState={initial({
          values: { acVoltage, dcVoltage },
          connections: { rem: false, txDc: false },
        })}
      />,
    );
    expect(lights()).toEqual([ac, on]);
  },
);
