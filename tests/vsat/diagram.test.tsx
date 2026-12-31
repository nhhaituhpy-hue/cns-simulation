import { it, expect, vi } from "vitest";
import { render, fireEvent, screen } from "@testing-library/react";
import { VsatSimulator } from "@/modules/operations/vsat/VsatSimulator";
it("can tour, step and change profiles", async () => {
  const changed = vi.fn();
  render(<VsatSimulator initialPanel="diagram" onState={changed} />);
  expect(await screen.findByLabelText("Sơ đồ khối VSAT")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Đi theo tín hiệu" }));
  fireEvent.click(screen.getByRole("button", { name: "Tiếp" }));
  expect(screen.getByText("Kiểm tra cáp và đồng bộ đầu vào E1.")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "TDM/TDMA" }));
  expect(screen.queryByText("MP4100")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "EN" }));
  expect(screen.getByRole("button", { name: "Step" })).toBeEnabled();
});
import { initial } from "@/modules/operations/vsat/engine";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";
afterEach(cleanup);
it("prevents scenario edits outside scope and blocks invalid IP before submission", () => {
  const changed = vi.fn();
  render(
    <VsatSimulator
      initialPanel="link"
      lang="en"
      initialState={initial({ chain: "tdma", allowed: ["ip"] })}
      training
      onState={changed}
    />,
  );
  expect(screen.getByLabelText("VLAN")).toBeDisabled();
  const field = screen.getByLabelText("IP address");
  fireEvent.change(field, { target: { value: "10.1.1.2" } });
  expect(field).toHaveAttribute("aria-invalid", "true");
  expect(screen.getByText("Apply")).toBeDisabled();
  fireEvent.click(screen.getByText("Cancel"));
  expect(field).toHaveValue("192.0.2.10");
  fireEvent.change(field, { target: { value: "192.0.2.24" } });
  fireEvent.click(screen.getByText("Apply"));
  expect(changed.mock.calls.at(-1)?.[0].values.ip).toBe("192.0.2.24");
});
it("localizes the selected object and offers inspection even if already selected", () => {
  const changed = vi.fn();
  render(<VsatSimulator initialPanel="diagram" onState={changed} />);
  expect(screen.getByRole("option", { name: "Anten" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Kiểm tra · Anten" }));
  expect(changed.mock.calls.at(-1)?.[0].events.at(-1).command).toEqual({
    type: "inspect",
    source: "diagram",
    key: "antenna",
  });
});
it("presents a slot strip for the TDMA profile only and freezes playback on pause", () => {
  render(<VsatSimulator lang="en" initialPanel="diagram" />);
  expect(screen.queryByLabelText("TDMA slots")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "TDM/TDMA" }));
  fireEvent.click(screen.getByRole("button", { name: "Pause" }));
  expect(
    screen.getByLabelText("TDMA slots").querySelectorAll("i"),
  ).toHaveLength(5);
  expect(
    screen.getByLabelText("TDMA slots").querySelectorAll("[data-active=true]"),
  ).toHaveLength(1);
});
it('does not highlight the simulated LNB fault location on the assigned diagram', () => {
  const state = initial({ values: { lnbPower: false }, allowed: ['lnbPower'] });
  render(<VsatSimulator initialState={state} training lang="en" initialPanel="diagram" />);
  const lnb = screen.getByRole('button', { name: 'LNB' });
  expect(lnb).toHaveAttribute('data-stop', 'false');
  fireEvent.click(lnb);
  expect(screen.queryByText('No LNB power')).toBeNull();
  expect(screen.queryByText(/RX ×/)).toBeNull();
});
