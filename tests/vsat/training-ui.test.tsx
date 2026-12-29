import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Wizard } from "@/modules/operations/vsat/TrainingWizard";
import { parseVsatScenarioDefinition, samples } from "@/modules/operations/vsat/scenario";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
function click(name: string | RegExp) {
  fireEvent.click(screen.getByRole("button", { name }));
}
function change(name: string | RegExp, value: string) {
  fireEvent.change(screen.getByLabelText(name), { target: { value } });
}
it("authors a template with fault injection, edited grading targets and review before saving a source", () => {
  const save = vi.fn();
  render(
    <Wizard
      initial={{ ...samples[0], id: "new-id" }}
      lang="en"
      busy={false}
      creating
      cancel={vi.fn()}
      save={save}
      preview={(d) => <div>{d.titleEn} PREVIEW</div>}
    />,
  );
  change("Training template", samples[2].id);
  change("Title (EN)", "Antenna check");
  change("Simulation limit (s)", "450");
  click("Next");
  change("Inject fault", "snmp");
  click("Add fault");
  click("Next");
  change("Maximum active alarms", "2");
  click("Next");
  click("Preview");
  expect(screen.getByText("Antenna check PREVIEW")).toBeVisible();
  expect(save).not.toHaveBeenCalled();
  click("Save scenario");
  const d = save.mock.calls[0][0];
  expect(parseVsatScenarioDefinition(d)).toMatchObject({
    id: "new-id",
    titleEn: "Antenna check",
    chain: "tdma",
    timeLimitSeconds: 450,
    faults: { snmp: true },
    targets: { maxAlarms: 2 },
  });
});

it("blocks a no-op answer and can build and reorder a custom SCPC task with explicit grants", () => {
  const save = vi.fn();
  const d = { ...samples[0], values: { carrier: false }, allowed: [], steps: [] };
  render(
    <Wizard
      initial={d}
      lang="en"
      busy={false}
      creating
      cancel={vi.fn()}
      save={save}
      preview={() => null}
    />,
  );
  click("Next");
  click("Next");
  change("Action", "set");
  change("Object", "txFreq");
  click("Add step");
  click("Next");
  expect(screen.getByRole("alert")).toHaveTextContent(/no change/i);
  click("Remove to edit");
  fireEvent.click(screen.getByRole("checkbox", { name: "CDM-570AL · Tx frequency" }));
  change("Object", "carrier");
  click("Add step");
  change("Action", "inspect");
  change("Object", "cdm");
  click("Add step");
  fireEvent.click(screen.getAllByRole("button", { name: "Up" })[1]);
  click("Next");
  click("Save scenario");
  expect(save.mock.calls[0][0]).toMatchObject({
    allowed: ["carrier"],
    steps: [
      { kind: "inspect", key: "cdm" },
      { kind: "set", key: "carrier", value: true },
    ],
  });
});

it("shows localized setup errors on blur and moves focus back to the bad value", () => {
  render(
    <Wizard
      initial={samples[2]}
      lang="vi"
      busy={false}
      creating
      cancel={vi.fn()}
      save={vi.fn()}
      preview={() => null}
    />,
  );
  click("Tiếp theo");
  const input = screen.getByLabelText(/Góc phương vị/);
  fireEvent.change(input, { target: { value: "1000" } });
  expect(input).toHaveAttribute("aria-invalid", "false");
  fireEvent.blur(input);
  expect(input).toHaveAttribute("aria-invalid", "true");
  click("Tiếp theo");
  expect(input).toHaveFocus();
  expect(screen.getByRole("alert")).toHaveTextContent(/giá trị ban đầu/i);
});
