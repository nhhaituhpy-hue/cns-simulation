import { TrainingOutlet } from "@/components/vor/training-outlet";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TxGroundCheck } from "@/components/vor/screens/tx-ground-check";
import { DiagnosticsWorkspace } from "@/components/vor/screens/diagnostics-workspace";
import { useVorPmdtStore } from "@/stores/vor-pmdt-store";

beforeEach(() => useVorPmdtStore.getState().reset());
const s = () => useVorPmdtStore.getState();

describe("G21 ground check screen", () => {
  it("shows placeholders and the model limitation note before any run", () => {
    render(<TxGroundCheck txNumber={1} />, { wrapper: TrainingOutlet });
    expect(screen.queryByText(/No ground check has been run/)).toBeNull();
    expect(screen.getByText(/Training model only/).closest(".pmdt-ground-check")).toBeNull();
    expect(screen.getByRole("button", { name: "Run" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
    expect(screen.getAllByText("—").length).toBeGreaterThan(10);
  });

  it("runs, completes on the simulated clock and fills the tables from the snapshot", () => {
    render(<TxGroundCheck txNumber={1} />, { wrapper: TrainingOutlet });
    fireEvent.click(screen.getByRole("button", { name: "Run" }));
    expect(screen.getByRole("status")).toHaveTextContent("in progress");
    expect(screen.getByRole("button", { name: "Run" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeEnabled();
    act(() => s().advanceMonitorTime(60));
    expect(screen.getByRole("status")).toHaveTextContent("Completed");
    expect(screen.getByRole("status")).toHaveTextContent("Monitor 2");
    const spreadRow = screen.getByText("Error Spread").closest("tr");
    expect(spreadRow?.textContent).not.toContain("—");
  });

  it("opens Advanced with print, copy, save and close actions over the snapshot", () => {
    const createObjectURL = vi.fn(() => "blob:ground-check");
    const revokeObjectURL = vi.fn();
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    render(<TxGroundCheck txNumber={2} />);
    fireEvent.click(screen.getByRole("button", { name: "Run" }));
    act(() => s().advanceMonitorTime(60));
    fireEvent.click(screen.getByRole("button", { name: "Advanced..." }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText(/Duantal Error/)).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Print" })).toBeEnabled();
    expect(within(dialog).getByRole("button", { name: "Copy" })).toBeEnabled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Save As" }));
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("G21 diagnostics screen", () => {
  it("labels diagnostics as a trainer model on both tabs without inventing a NOTAM warning", () => {
    render(<DiagnosticsWorkspace />, { wrapper: TrainingOutlet });
    expect(screen.getByText(/Trainer model: these diagnostics simulate/).closest(".pmdt-diagnostics")).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: "Fault Isolation" }));
    expect(screen.getByText(/Trainer model: these diagnostics simulate/).closest(".pmdt-diagnostics")).toBeNull();
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    expect(screen.queryByText(/Issue a NOTAM/)).not.toBeInTheDocument();
  });
});
