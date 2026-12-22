import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { PmdtLayout } from "@/components/dme/pmdt-layout";
import { useDmePmdtStore } from "@/stores/dme-pmdt-store";

const state = () => useDmePmdtStore.getState();

beforeEach(() => {
  state().reset();
  const account = state().data.securityAccounts.find((item) => item.securityLevel === 3)!;
  expect(state().login(account.userId, account.password)).toBe(true);
  expect(state().setLocalMode(true)).toBe(true);
});

describe("DME 1119A station screens (photo alignment)", () => {
  it("keeps training notes outside the PMDT window", () => {
    render(<PmdtLayout />);
    act(() => state().openView("diagnostics", "diagnostics-fault-isolation", ["Diagnostics", "Fault Isolation"], "Fault Isolation"));
    const diagnosticsNote = screen.getByText(/kết quả Diagnostics ở bản huấn luyện/);
    expect(diagnosticsNote.closest(".dme-pmdt-window")).toBeNull();
    expect(screen.queryByText("Run a diagnostic to populate the result.")).toBeNull();

    act(() => state().openView("monitor-special-tests", "monitor-special-tests", ["Special Tests"], "Special Tests"));
    const specialNote = screen.getByText(/trong Special Test Mode/);
    expect(specialNote.closest(".dme-pmdt-window")).toBeNull();

    act(() => state().openView("monitor-1-calibration", "monitor-1-calibration", ["Calibration"], "Calibration"));
    const calibrationHint = screen.getByText(/Chưa có bản lưu hiệu chuẩn/);
    expect(calibrationHint.closest(".dme-pmdt-window")).toBeNull();
    expect(screen.getByText("Calibration Data").closest(".dme-pmdt-window")).toBeNull();
  });

  it("removes simulator-only rows from RMS Status and Power Supply Data", () => {
    render(<PmdtLayout />);
    act(() => state().openView("rms-status", "rms-status-main", ["RMS", "Status"], "RMS Status"));
    expect(screen.queryByText("Audio Select")).toBeNull();
    expect(screen.queryByText("System Fan")).toBeNull();
    act(() => state().openView("rms-data", "rms-power-supply", ["RMS", "Data"], "Power Supply Data"));
    expect(screen.getByText("BCPS 1 Comm Fault")).toBeInTheDocument();
    expect(screen.queryByText("BCPS 1 Charger")).toBeNull();
    expect(screen.queryByText("BCPS 2 Charger")).toBeNull();
  });

  it("keeps the station columns in Parameter Change and monitor tables", () => {
    render(<PmdtLayout />);
    act(() => state().openView("rms-logs", "rms-logs-parameter-change", ["RMS", "Logs"], "Parameter Change"));
    expect(screen.getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual(["Time Tag", "User Name", "File"]);
    act(() => state().openView("monitor-data", "monitor-integral", ["Monitors", "Data"], "Integral"));
    expect(screen.queryByRole("columnheader", { name: "Parameter" })).toBeNull();
  });

  it("matches station alarm-limit rows and abbreviations", () => {
    render(<PmdtLayout />);
    act(() => state().openView("monitor-1-test-results", "monitor-1-test-alarm-limits", ["Monitor 1", "Test Results"], "Alarm Limits"));
    expect(screen.queryByRole("rowheader", { name: "VSWR" })).toBeNull();
    expect(screen.getByRole("rowheader", { name: "Tx Freq Error" })).toBeInTheDocument();
    expect(screen.getByRole("rowheader", { name: "Rx Freq Error" })).toBeInTheDocument();
  });

  it("shows the full calibration list and Disable Calibration Parameters", () => {
    render(<PmdtLayout />);
    act(() => state().openView("monitor-1-calibration", "monitor-1-calibration", ["Calibration"], "Calibration"));
    expect(screen.getByLabelText("Integral Tx Power Scale")).toBeInTheDocument();
    const disable = screen.getByRole("button", { name: "Disable Calibration Parameters" });
    expect(disable).toBeEnabled();
    fireEvent.click(disable);
    expect(state().calibrationParametersDisabled.monitor1).toBe(true);
    expect(screen.getByText("Calibration parameters disabled")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Disable Calibration Parameters" })).toBeDisabled();
  });

  it("uses OR/AND radios for Voting Logic", () => {
    render(<PmdtLayout />);
    act(() => state().openView("rms-config", "rms-config-general", ["RMS", "Configuration"], "General"));
    const or = screen.getByRole("radio", { name: "OR" });
    const and = screen.getByRole("radio", { name: "AND" });
    expect(and).toBeChecked();
    fireEvent.click(or);
    expect(state().configDraft.rmsConfigGeneral.votingLogic).toBe("OR");
    expect(screen.queryByText("Smoke Alarm Installed")).toBeNull();
    expect(screen.getByText("Smoke Alarm")).toBeInTheDocument();
    expect(screen.getByText("Exit Delay (minutes)")).toBeInTheDocument();
  });

  it("uses exclusive test-mode radios and the station Monitor Selection options", () => {
    render(<PmdtLayout />);
    act(() => state().openView("monitor-special-tests", "monitor-special-tests", ["Special Tests"], "Special Tests"));
    expect(screen.getByRole("tab", { name: "Manual Tests" })).toBeInTheDocument();
    const decoder = screen.getAllByRole("radio", { name: "Decoder Tests" })[0];
    fireEvent.click(decoder);
    expect(state().specialTestParameters.monitor1.decoderTestsEnabled).toBe(true);
    expect(state().specialTestParameters.monitor1.prfTestEnabled).toBe(false);
    expect(state().specialTestParameters.monitor1.cwModeEnabled).toBe(false);
    const selection = screen.getByRole("combobox", { name: "Monitor Selection" });
    expect(within(selection).getByRole("option", { name: "Normal" })).toBeInTheDocument();
    expect(selection).toHaveValue("normal");
    expect(screen.getByLabelText("Monitor 1 Interrogation Frequency")).toHaveValue("Center");
  });

  it("renders the station branding, TX #1 headers and Monitors/RTCs heading", () => {
    render(<PmdtLayout />);
    expect(screen.getByText("Selex ES")).toBeInTheDocument();
    expect(screen.getByText("A Finmeccanica Company")).toBeInTheDocument();
    act(() => state().openView("tx-data", "tx-data-main", ["Transmitters", "Data"], "Transmitter Data"));
    expect(screen.getByRole("columnheader", { name: "Tx #1" })).toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Condition" })).toBeNull();
    act(() => state().openView("rms-config", "rms-config-station", ["RMS", "Configuration"], "Station"));
    expect(screen.getByText("Monitors/RTCs")).toBeInTheDocument();
    expect(screen.queryByText("System Components Reference")).toBeNull();
  });

  it("formats RMS configuration numbers and shows working spin controls", () => {
    render(<PmdtLayout />);
    act(() => state().openView("rms-config", "rms-config-ad-limits", ["RMS", "Configuration"], "A/D Limits"));
    const low = document.getElementById("dme-rms-rmsAdData-0-low") as HTMLInputElement;
    expect(low.value).toBe("-5.00");
    const increase = screen.getByRole("button", { name: "Increase rmsAdData.0.low" });
    fireEvent.click(increase);
    expect(state().configDraft.rmsAdData[0].low).toBe(-4.99);
    const high = document.getElementById("dme-rms-rmsAdData-0-high") as HTMLInputElement;
    expect(high.value).toBe("5.00");
  });

  it("shows None for the station interlock control option without changing its stored value", () => {
    render(<PmdtLayout />);
    act(() => state().openView("rms-config", "rms-config-general", ["RMS", "Configuration"], "General"));
    const select = document.getElementById("dme-rms-rmsConfigGeneral-interlockControl") as HTMLSelectElement;
    expect(select.value).toBe("Not Applicable");
    expect(select.selectedOptions[0].textContent).toBe("None");
    expect(state().configDraft.rmsConfigGeneral.interlockControl).toBe("Not Applicable");
  });

  it("keeps simulator-only sidebar banners out of the window", () => {
    useDmePmdtStore.setState({ needBackup: true });
    render(<PmdtLayout />);
    expect(screen.queryByText("Need Backup")).toBeNull();
  });
});
