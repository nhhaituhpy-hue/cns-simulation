import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { VsatSimulator } from "@/modules/operations/vsat/VsatSimulator";
import { initial } from "@/modules/operations/vsat/engine";
afterEach(cleanup);
it("opens the approved GEO view with three fixed TST anchors and bilingual station information", () => {
  const log = vi.fn();
  render(<VsatSimulator onState={log} />);
  const geo = screen.getByRole("region", { name: "VSAT GEO" });
  expect(geo.querySelectorAll("[data-beam]")).toHaveLength(3);
  const city = geo.querySelector<HTMLElement>('[data-site="city"]');
  const beam = geo.querySelector('[data-beam="city"]');
  expect(city?.style.left).toBe("47.14%");
  expect(city?.style.top).toBe("77.25%");
  // Approved mainland anchor on the 1920 × 1080 background.
  expect(Math.round(Number(beam?.getAttribute("x2")))).toBe(905);
  expect(Math.round(Number(beam?.getAttribute("y2")))).toBe(834);
  for (const name of [
    "Vệ tinh GEO",
    "TP. Hồ Chí Minh",
    "Song Tử Tây",
    "Trường Sa Lớn",
  ]) {
    const b = screen.getByRole("button", { name });
    fireEvent.click(b);
    expect(b).toHaveAttribute("aria-pressed", "true");
  }
  expect(log.mock.calls.at(-1)?.[0].events).toHaveLength(0);
  fireEvent.click(screen.getByRole("button", { name: "EN" }));
  fireEvent.click(screen.getByRole("button", { name: "GEO satellite" }));
  expect(screen.getByText(/stationary relative/)).toBeVisible();
});
it("shares attenuation with the RF engine and never edits training from the geographic view", () => {
  const log = vi.fn();
  const { unmount } = render(<VsatSimulator onState={log} />);
  const rain = screen.getByRole("slider", { name: "Mưa" });
  fireEvent.change(rain, { target: { value: "5" } });
  expect(screen.getByText("DEGRADED")).toBeVisible();
  fireEvent.change(rain, { target: { value: "9" } });
  expect(screen.getByText("UNLOCK")).toBeVisible();
  expect(log.mock.calls.at(-1)?.[0].values.rain).toBe(9);
  fireEvent.change(rain, { target: { value: "0" } });
  fireEvent.change(screen.getByRole("slider", { name: "Lệch anten" }), {
    target: { value: "3" },
  });
  expect(log.mock.calls.at(-1)?.[0].values.azimuth).toBe(183);
  expect(screen.getByText("UNLOCK")).toBeVisible();
  unmount();
  render(<VsatSimulator training initialState={initial({ allowed: [] })} />);
  expect(screen.queryByRole("slider", { name: "Mưa" })).toBeNull();
});
it("keeps a single 2D network view and reduces the active trails in light mode", () => {
  const { container } = render(<VsatSimulator />);
  const packets = () => container.querySelectorAll("[data-packet]").length;
  const before = packets();
  expect(before).toBeGreaterThan(0);
  const b = screen.getByRole("button", { name: "Chế độ 2D nhẹ" });
  fireEvent.click(b);
  expect(b).toHaveAttribute("aria-pressed", "true");
  expect(packets()).toBeLessThan(before);
  expect(packets()).toBeGreaterThan(0);
  expect(container.querySelectorAll("[data-site]")).toHaveLength(4);
  expect(container.querySelectorAll("nav button")).toHaveLength(10);
});
