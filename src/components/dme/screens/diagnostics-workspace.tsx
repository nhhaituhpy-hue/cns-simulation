"use client";

import { PmdtToolbar } from "../pmdt-toolbar";
import { TrainingContent } from "../training-outlet";
import { DME_DIAGNOSTIC_DURATIONS_SECONDS } from "@/lib/dme1119a";
import { useDmePmdtStore } from "@/stores/dme-pmdt-store";

type DiagnosticsView = "diagnostics-power-up" | "diagnostics-fault-isolation";

const powerUpColumns = ["RMS", "Monitor 1", "Monitor 2", "RTC 1", "RTC 2"] as const;
const powerUpRows = ["CPU Functional Test", "RAM Check", "PROM Check", "EEPROM Check"] as const;
const faultIsolationRows = [
  "Logon / RMM",
  "Power Supplies",
  "Monitor",
  "Rx/Tx Controller",
  "Power Amplifiers",
  "Transponder",
  "Control",
] as const;

function DiagnosticMark({ good }: { good: boolean }) {
  return <span className={`pmdt-diagnostics-mark ${good ? "pmdt-diagnostics-mark--good" : "pmdt-diagnostics-mark--fault"}`}>{good ? "G" : "R"}</span>;
}

function PowerUpResults() {
  const timestamp = useDmePmdtStore((state) => state.data.timestamp);
  const connected = useDmePmdtStore((state) => state.data.connected);
  const diagnosticState = useDmePmdtStore((state) => state.scenarioDiagnosticState);
  const diagnosticsOutcome = useDmePmdtStore((state) => state.diagnosticsOutcome);
  // Power-up checks are not the results of a subsequent Fault Isolation run.
  return (
    <div className="pmdt-diagnostics-power-up">
      <time className="pmdt-monitor-date">{timestamp}</time>
      {diagnosticState.completed && diagnosticState.result ? <p className="pmdt-diagnostics-result-summary" role="status"><strong>Diagnostics:</strong> {diagnosticState.result}</p> : null}
      {!diagnosticState.completed && diagnosticsOutcome ? <p className="pmdt-diagnostics-result-summary" role="status"><strong>{diagnosticsOutcome.mode === "full" ? "Full Diagnostics" : "On Air Diagnostics"}:</strong> {diagnosticsOutcome.result}</p> : null}
      <table className="pmdt-diagnostics-power-table">
        <thead><tr><th scope="col" />{powerUpColumns.map((column) => <th key={column} scope="col">{column}</th>)}</tr></thead>
        <tbody>
          {powerUpRows.map((row) => (
            <tr key={row}>
              <th scope="row">{row}</th>
              {powerUpColumns.map((column) => <td key={column}><DiagnosticMark good={connected} /></td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function FaultIsolation() {
  const securityLevel = useDmePmdtStore((state) => state.securityLevel);
  const loginDialogOpen = useDmePmdtStore((state) => state.loginDialogOpen);
  const local = useDmePmdtStore((state) => state.data.local);
  const diagnosticsRunning = useDmePmdtStore((state) => state.diagnosticsRunning);
  const runDiagnostics = useDmePmdtStore((state) => state.runDiagnostics);
  const cancelDiagnostics = useDmePmdtStore((state) => state.cancelDiagnostics);
  const diagnosticState = useDmePmdtStore((state) => state.scenarioDiagnosticState);
  const diagnosticsRunState = useDmePmdtStore((state) => state.diagnosticsRunState);
  const diagnosticsOutcome = useDmePmdtStore((state) => state.diagnosticsOutcome);
  const failed = diagnosticsOutcome?.faultedSubsystems ?? diagnosticState.faultedSubsystems;
  const rowComplete = (index: number) => Boolean(failed) || Boolean(diagnosticsRunState &&
    index < Math.floor(diagnosticsRunState.elapsedSeconds / DME_DIAGNOSTIC_DURATIONS_SECONDS[diagnosticsRunState.mode] * faultIsolationRows.length));
  const rowGood = (row: string) => !failed?.includes(row);
  const rowDecided = Boolean(failed);
  const canFull = securityLevel >= 3 && !loginDialogOpen && local;
  const canOnAir = securityLevel >= 2 && !loginDialogOpen;
  return (
    <div className="pmdt-diagnostics-fault-isolation dme-pmdt-diagnostics-fault-isolation">
      <table className="pmdt-diagnostics-fault-table">
        <thead><tr><th scope="col">Sub System</th><th scope="col">Progress</th><th scope="col">Results</th></tr></thead>
        <tbody>
          {faultIsolationRows.map((row, index) => (
            <tr key={row}><th scope="row">{row}</th><td><span className={`pmdt-diagnostics-progress ${rowComplete(index) ? "pmdt-diagnostics-progress--complete" : ""}`} /></td><td>{rowDecided ? <DiagnosticMark good={rowGood(row)} /> : null}</td></tr>
          ))}
        </tbody>
      </table>
      <div className="pmdt-diagnostics-fault-results">
        <span>Fault Isolation Results</span>
        <div className="pmdt-diagnostics-results-box" role="status">{diagnosticState.completed ? diagnosticState.result ?? "NO FAULT FOUND" : diagnosticsOutcome ? diagnosticsOutcome.result : diagnosticsRunState ? `Diagnostics running… ${Math.floor(diagnosticsRunState.elapsedSeconds)} / ${DME_DIAGNOSTIC_DURATIONS_SECONDS[diagnosticsRunState.mode]} s` : null}</div>
      </div>
      <TrainingContent><p className="pmdt-diagnostics-model-note" role="note">Lưu ý: kết quả Diagnostics ở bản huấn luyện là mô hình mô phỏng suy ra từ trạng thái thiết bị hiện tại, không phải kết quả BITE thật của thiết bị.</p></TrainingContent>
      {canFull ? <p className="pmdt-diagnostics-notam-warning">Full Diagnostics changes the radiated signal. Issue a NOTAM before running this test.</p> : null}
      <div className="pmdt-diagnostics-fault-actions">
        <button type="button" disabled={!canFull || diagnosticsRunning} onClick={() => runDiagnostics("full")}>Run Full<br />Diagnostics</button>
        <button type="button" disabled={!diagnosticsRunning} onClick={cancelDiagnostics}>Cancel</button>
        <button type="button" disabled={!canOnAir || diagnosticsRunning} onClick={() => runDiagnostics("on-air")}>Run On Air<br />Diagnostics</button>
      </div>
      <div className="dme-pmdt-periodic-results">
        <span>Periodic Fault Isolation Results</span>
        <output>No periodic test data</output>
      </div>
    </div>
  );
}

export function DiagnosticsWorkspace() {
  const activeView = useDmePmdtStore((state) => state.activeView);
  const openView = useDmePmdtStore((state) => state.openView);
  const view = activeView === "diagnostics-fault-isolation" ? activeView : "diagnostics-power-up";

  function select(nextView: DiagnosticsView, label: string) {
    openView("diagnostics", nextView, ["Diagnostics", label], label);
  }

  return (
    <section className="pmdt-diagnostics dme-screen flex min-h-full flex-col" aria-label="Diagnostics Data and Commands">
      <PmdtToolbar title="Diagnostics Data and Commands" />
      <div className="pmdt-diagnostics-tabs" role="tablist" aria-label="Diagnostics tabs">
        <button type="button" role="tab" aria-selected={view === "diagnostics-power-up"} onClick={() => select("diagnostics-power-up", "Power Up Results")}>Power Up Results</button>
        <button type="button" role="tab" aria-selected={view === "diagnostics-fault-isolation"} onClick={() => select("diagnostics-fault-isolation", "Fault Isolation")}>Fault Isolation</button>
      </div>
      <div className="pmdt-diagnostics-content">{view === "diagnostics-fault-isolation" ? <FaultIsolation /> : <PowerUpResults />}</div>
    </section>
  );
}
