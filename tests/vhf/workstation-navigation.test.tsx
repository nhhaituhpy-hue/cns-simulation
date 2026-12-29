import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { VhfSimulator } from "@/modules/operations/vhf/VhfSimulator";
import { samples, startScenario } from "@/modules/operations/vhf/scenario";

afterEach(cleanup);

it("filters diagram shortcuts and sends the selected unit to each allowed desk without mounting the rack", () => {
  const initialState = startScenario({ ...samples[2], allowedPanels: ["diagram", "mdt", "rcms"] }, "run");
  const { container } = render(<VhfSimulator training initialState={initialState} lang="en" />);
  for (const desk of ["MDT", "RCMS"]) {
    const diagram = within(screen.getByRole("region", { name: "VHF block diagram" }));
    expect(diagram.queryByRole("button", { name: /Open rack|Check wiring|^RRC$|^VCS$/ })).toBeNull();
    expect(container.querySelector("[data-zoom]")).toBeNull();
    fireEvent.click(diagram.getByRole("button", { name: "RA-7203" }));
    fireEvent.click(diagram.getByRole("button", { name: desk }));
    expect(screen.getByText(`${desk} / TST / RA-7203`)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Block diagram" }));
  }
});

it("opens a selected unit on the same rack from the diagram", () => {
  const { container } = render(<VhfSimulator initialPanel="diagram" lang="en" />);
  fireEvent.click(screen.getByRole("button", { name: "RA-7203" }));
  fireEvent.click(screen.getByRole("button", { name: "Open rack" }));
  expect(container.querySelector("[data-zoom]")).toHaveAttribute("data-zoom", "rx");
});

it("limits optional signal trace to the free simulator", () => {
  const free = render(<VhfSimulator lang="en" />);
  expect(screen.getByRole("button", { name: "Signal trace" })).toHaveAttribute("aria-expanded", "false");
  free.unmount();
  render(<VhfSimulator lang="en" training initialState={startScenario(samples[2], "run")} />);
  expect(screen.queryByRole("button", { name: "Signal trace" })).toBeNull();
});
