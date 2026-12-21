import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { RmsConfigLayout } from "@/components/vor/screens/rms-config-layout";
import { RmsLogsParameters } from "@/components/vor/screens/rms-logs-parameters";
import { RmsPowerSupply } from "@/components/vor/screens/rms-power-supply";
import { useVorPmdtStore } from "@/stores/vor-pmdt-store";

describe("DVOR 1150A RMS station", () => {
  beforeEach(() => useVorPmdtStore.getState().reset());

  it("pairs readings by parameter without changing the measurement IDs", () => {
    const { data, setOverride } = useVorPmdtStore.getState();
    const rmsCurrentData = [...data.rmsCurrentData].reverse();
    useVorPmdtStore.setState({ data: { ...data, rmsCurrentData } });
    setOverride("rmsCurrentData.0.amps", 6.7);
    const { container } = render(<RmsPowerSupply />);

    expect(screen.queryAllByText("Parameter")).toHaveLength(0);
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    expect(screen.getAllByRole("rowheader")).toHaveLength(data.rmsVoltageData.length);
    expect(screen.getByText("Amps").closest("tr")).toBe(screen.getByText("+24 VDC").closest("tr"));
    data.rmsVoltageData.forEach(({ parameter }, index) => {
      const row = screen.getByText(parameter).closest("tr")!;
      expect(row.querySelector(`[data-vor-field-id="rmsVoltageData.${index}.volts"]`)).toBeInTheDocument();
      const current = rmsCurrentData.findIndex((entry) => entry.parameter === parameter);
      const amps = row.querySelector('[data-vor-field-id$=".amps"]');
      if (current < 0) expect(amps).toBeNull();
      else expect(amps).toHaveAttribute("data-vor-field-id", `rmsCurrentData.${current}.amps`);
    });
    expect(container.querySelector('[data-vor-field-id="rmsCurrentData.0.amps"]')).toHaveTextContent("6.7");
    expect(screen.getByText("BCPS 2 Comm Fault")).toBeInTheDocument();
  });

  it("keeps the nine DC rails and six paired limit rows with their original thresholds", () => {
    const { openView, setOverride } = useVorPmdtStore.getState();
    openView("rms-config", "rms-config-power-limits", ["RMS", "Configuration"], "Power Supply Limits");
    setOverride("rmsCurrentData.4.preHigh", 14.5);
    const { container } = render(<RmsConfigLayout />);

    expect(screen.queryAllByText("Parameter")).toHaveLength(0);
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    expect(screen.getAllByRole("rowheader")).toHaveLength(15);
    const thresholds = ["low", "preLow", "preHigh", "high"];
    const rows = [
      ["AC Input", 9, 0], ["OB Light", 10, 1], ["Tx 1 48 V PS", 11, 2],
      ["Tx 2 48 V PS", 13, 4], ["Battery 1", 15, 6], ["Battery 2", 16, 7],
    ] as const;
    for (const [label, volts, amps] of rows) {
      const row = screen.getByText(label).closest("tr")!;
      expect(Array.from(row.querySelectorAll("input"), (input) => input.dataset.vorFieldId)).toEqual([
        ...thresholds.map((key) => `rmsVoltageData.${volts}.${key}`),
        ...thresholds.map((key) => `rmsCurrentData.${amps}.${key}`),
      ]);
    }
    expect(container.querySelectorAll("tbody input")).toHaveLength(84);
    expect(container.querySelector('[data-vor-field-id="rmsCurrentData.4.preHigh"]')).toHaveValue("14.5");
    expect(container.querySelector('[data-vor-field-id="rmsVoltageData.3.low"]')).toHaveValue("-13.20");
  });

  it("displays only Time Tag, User Name and File in Parameter Change", () => {
    const { parameterChangeLogs, setOverride } = useVorPmdtStore.getState();
    setOverride("rmsParameterLogs.0.file", "Power Supply Limits");
    render(<RmsLogsParameters />);

    expect(screen.getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual([
      "Time Tag", "User Name", "File",
    ]);
    const rows = screen.getByRole<HTMLTableElement>("table").tBodies[0].rows;
    expect(rows).toHaveLength(parameterChangeLogs.length);
    for (const row of rows) expect(row.cells).toHaveLength(3);
    expect(rows[0].cells[2]).toHaveTextContent("Power Supply Limits");
    expect(rows[0].cells[2]).toHaveAttribute("data-vor-field-id", "rmsParameterLogs.0.file");
  });

  it("groups each Digital I/O delay with its own input and retains Automatic Restarts", () => {
    const { container } = render(<RmsConfigLayout />);
    for (const [label, field, value] of [["Exit", "exitDelay", "30"], ["Entry", "entryDelay", "5"]]) {
      const input = screen.getByLabelText(`${label} Delay (minutes)`);
      expect(input).toHaveAttribute("data-vor-field-id", `rmsConfigGeneral.${field}`);
      expect(input).toHaveValue(value);
    }
    for (const field of ["automaticRestartsEnabled", "firstRestartDelay", "numberOfAutomaticRestarts"]) {
      expect(container.querySelector(`[data-vor-field-id="rmsConfigGeneral.${field}"]`)).toBeInTheDocument();
    }
  });
});
