import { act, render, screen, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { PmdtLayout } from "@/components/vor/pmdt-layout";
import { useVorPmdtStore } from "@/stores/vor-pmdt-store";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
}));

const state = useVorPmdtStore.getState;
beforeEach(() => {
  state().reset();
  useVorPmdtStore.setState({ loginDialogOpen: false });
  state().openScreen("tx-data", ["Transmitters", "Data"], "Data");
});

it("keeps examiner controls outside the station and removes them for students", () => {
  const { rerender } = render(<PmdtLayout mode="preview" scenarioAuthoringEnabled />);
  const device = screen.getByRole("region", { name: "VOR PMDT Simulator" });
  expect(within(device).getByText("VSWR")).toBeVisible();
  expect(screen.getByText("Identification / Keyer").closest(".pmdt-classic-window")).toBeNull();
  expect(screen.getByLabelText("TX1 observed external signal")).toBeInTheDocument();
  rerender(<PmdtLayout mode="student" />);
  expect(screen.queryByText("Identification / Keyer")).toBeNull();
  expect(screen.queryByLabelText("TX1 observed external signal")).toBeNull();
});

it("keeps only the active training notice, outside the native window", () => {
  render(<PmdtLayout mode="preview" />);
  expect(screen.queryByText("Identification / Keyer")).toBeNull();
  act(() => state().openScreen("monitor-2-offsets", ["Monitor 2", "Offsets & Scale Factors"], "Offsets"));
  expect(screen.getByText(/Chỉ lưu cấu hình/).closest(".pmdt-classic-window")).toBeNull();
  act(() => state().openScreen("diagnostics", ["Diagnostics"], "Diagnostics"));
  expect(screen.queryByText(/Chỉ lưu cấu hình/)).toBeNull();
  expect(screen.getByText(/Trainer model:/).closest(".pmdt-classic-window")).toBeNull();
});
