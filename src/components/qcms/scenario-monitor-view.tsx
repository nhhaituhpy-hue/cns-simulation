"use client";

import { BackControl } from "@/components/ui/back-control";
import Link from "next/link";
import { ArrowLeft } from "@phosphor-icons/react/dist/csr/ArrowLeft";
import { Warning } from "@phosphor-icons/react/dist/csr/Warning";
import { WarningCircle } from "@phosphor-icons/react/dist/csr/WarningCircle";
import { useEffect, useState } from "react";
import { completeExamAttemptItemAction } from "@/lib/exams/actions";
import type { OfficialExamScenarioContext } from "@/lib/exams/client-types";
import type { Scenario } from "@/lib/types";
import { HardwareDiagnosisWorkspace } from "@/components/hardware/hardware-diagnosis-workspace";
import { usePracticeSubmission } from "@/components/scenario/attempt-feedback-client";
import { useTerminalStore } from "@/stores/terminal-store";
import { PracticeFeedbackButton } from "@/components/scenario/practice-feedback-button";
import { useRecordingStore } from "@/stores/recording-store";
import { useScenarioStore } from "@/stores/scenario-store";
import { GeneralSettingsDialog } from "./general-settings-dialog";
import { DIFFICULTY_DETAILS } from "./qcms-utils";
import { ElapsedTimer } from "./elapsed-timer";
import { LogWindow } from "./log-window";
import { QcmsToolbar, type QcmsPanel } from "./qcms-toolbar";
import { ReplayDialog } from "./replay-dialog";
import { ScenarioMonitorLoading } from "./student-loading";
import { SiteMonitor } from "./site-monitor";

type ScenarioMonitorViewProps = {
  scenarioId: string;
  autoOpenHardware?: boolean;
  officialExam?: OfficialExamScenarioContext;
  officialScenario?: Scenario;
};

export function ScenarioMonitorView({
  scenarioId,
  autoOpenHardware = false,
  officialExam,
  officialScenario,
}: ScenarioMonitorViewProps) {
  const recording = useRecordingStore();
  const practice = usePracticeSubmission({
    moduleId: "ads-b", scenarioId, enabled: !officialExam,
    getPayload: () => {
      const state = useRecordingStore.getState();
      return { allActions: state.allActions, selectedActions: state.selectedActions,
        authenticatedCorrectly: state.authenticatedCorrectly, qcmsMonitoringOpened: state.qcmsMonitoringOpened,
        scenarioHardwareSelection: state.diagnosedComponentIds, scenarioHardwareInspected: state.inspectedComponentIds };
    },
  });
  const [activePanel, setActivePanel] = useState<QcmsPanel>("sites");
  const [groundStationsOpen, setGroundStationsOpen] = useState(true);
  const [showExitConfirm, setShowExitConfirm] = useState(false);
  const [officialSubmitted, setOfficialSubmitted] = useState(false);
  const [officialSaving, setOfficialSaving] = useState(false);
  const [officialError, setOfficialError] = useState<string | null>(null);
  const [hardwareDiagnosisRequested, setHardwareDiagnosisRequested] =
    useState(false);
  const [hardwareDiagnosisClosed, setHardwareDiagnosisClosed] = useState(false);
  const { isHydrated, storageError, hydrate, getScenarioById } =
    useScenarioStore();
  const scenario = officialScenario ?? getScenarioById(scenarioId);

  useEffect(() => {
    if (!officialScenario) hydrate();
  }, [hydrate, officialScenario]);

  useEffect(() => {
    if (scenario) {
      recording.beginAttempt(scenario.id, officialExam?.sessionKey ?? scenario.id);
    }
  }, [officialExam?.sessionKey, recording, scenario]);

  const showHardwareDiagnosis =
    hardwareDiagnosisRequested ||
    (!hardwareDiagnosisClosed &&
      (autoOpenHardware || recording.phase === "hardware"));

  function openHardwareDiagnosis() {
    setHardwareDiagnosisClosed(false);
    setHardwareDiagnosisRequested(true);
  }

  function closeHardwareDiagnosis() {
    setHardwareDiagnosisRequested(false);
    setHardwareDiagnosisClosed(true);
  }

  function selectQcmsPanel(panel: QcmsPanel) {
    setActivePanel(panel);
    if (panel === "sites") {
      setGroundStationsOpen(true);
    }
  }

  function showSitesPanel() {
    setActivePanel("sites");
    setGroundStationsOpen(true);
  }


  if (!officialScenario && !isHydrated) {
    return <ScenarioMonitorLoading />;
  }

  if (!scenario) {
    return (
      <section className="mx-auto flex min-h-[calc(100dvh-4rem)] w-full max-w-2xl flex-col items-center justify-center px-4 py-12 text-center sm:px-6">
        <WarningCircle
          aria-hidden
          size={38}
          weight="regular"
          className="text-[var(--text-muted)]"
        />
        <h1 className="mt-4 text-2xl font-bold text-[var(--text-primary)]">
          Không tìm thấy bài thực hành
        </h1>
        <p className="mt-2 max-w-[52ch] text-sm leading-6 text-[var(--text-secondary)]">
          Kịch bản có thể đã bị xóa hoặc đường dẫn không còn hợp lệ.
        </p>
        {officialExam ? (
          <Link
            href={officialExam.returnHref}
            className="mt-6 inline-flex min-h-11 items-center gap-2 rounded bg-[var(--accent)] px-4 text-sm font-semibold text-white hover:bg-[var(--accent-hover)]"
          >
            <ArrowLeft aria-hidden size={17} />
            Về danh sách bài thực hành
          </Link>
        ) : <div className="mt-6"><BackControl href="/student/ads-b" /></div>}
      </section>
    );
  }

  if (officialSubmitted && officialExam) {
    return (
      <section className="mx-auto flex min-h-[calc(100dvh-4rem)] w-full max-w-2xl flex-col items-center justify-center px-4 py-12 text-center sm:px-6">
        <h1 className="text-2xl font-bold text-[var(--text-primary)]">Đã nộp kịch bản ADS-B</h1>
        <p className="mt-3 max-w-[58ch] text-sm leading-6 text-[var(--text-secondary)]">Dữ liệu thao tác đã được lưu. Điểm chính thức sẽ do giám khảo nhập sau khi xem bài làm.</p>
        <Link href={officialExam.returnHref} className="mt-6 inline-flex min-h-11 items-center rounded-md bg-[var(--accent)] px-4 text-sm font-semibold text-white hover:bg-[var(--accent-hover)]">Về tiến độ môn thi</Link>
      </section>
    );
  }

  const difficulty = DIFFICULTY_DETAILS[scenario.difficulty];
  const hardwareAvailable =
    Boolean(scenario.hardwareFault) && recording.phase === "hardware";

  return (
    <section className="mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6 lg:px-8">
      <header className="flex flex-col gap-4 border-b border-[var(--border)] pb-5 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          {officialExam ? (
            <Link
              href={officialExam.returnHref}
              className="inline-flex min-h-9 items-center gap-2 rounded px-1 text-sm font-semibold text-[var(--accent)] hover:underline"
            >
              <ArrowLeft aria-hidden size={17} />
              Danh sách bài thực hành
            </Link>
          ) : <BackControl href="/student/ads-b" />}
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl">
              {scenario.title}
            </h1>
            <span
              className={`inline-flex rounded border px-2.5 py-1 text-xs font-semibold ${difficulty.className}`}
            >
              {difficulty.label}
            </span>
          </div>
          <p className="mt-2 max-w-[75ch] text-sm leading-6 text-[var(--text-secondary)]">
            {scenario.description}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {!officialExam ? (
            <PracticeFeedbackButton
              submission={practice}
              hideSubmit
              onRestart={() => {
                useTerminalStore.getState().clearPersistedSession();
                recording.resetAttempt();
                recording.beginAttempt(scenario.id);
                closeHardwareDiagnosis();
              }}
              moduleId="ads-b"
              scenarioId={scenario.id}
              scenarioName={scenario.title}
              getPayload={() => {
                const state = useRecordingStore.getState();
                return {
                  allActions: state.allActions,
                  selectedActions: state.selectedActions,
                  authenticatedCorrectly: state.authenticatedCorrectly,
                  qcmsMonitoringOpened: state.qcmsMonitoringOpened,
                  scenarioHardwareSelection: state.diagnosedComponentIds,
                  scenarioHardwareInspected: state.inspectedComponentIds,
                };
              }}
            />
          ) : null}
          <ElapsedTimer />
        </div>
      </header>

      {scenario.hardwareFault ? (
        <div className="mt-4 rounded-lg border border-[var(--border)] bg-white p-4">
          <ol
            aria-label="Tiến trình bài thực hành"
            className="grid gap-2 text-xs font-semibold sm:grid-cols-3"
          >
            {[
              ["1", "QCMS"],
              ["2", "Terminal"],
              ["3", "Sơ đồ phần cứng"],
            ].map(([number, label], index) => {
              const phaseIndex = {
                qcms: 0,
                terminal: 1,
                hardware: 2,
                completed: 3,
              }[recording.phase];
              const completed = index < phaseIndex;
              const active = index === phaseIndex;
              return (
                <li
                  key={number}
                  className={`rounded border px-3 py-2 ${
                    active
                      ? "border-blue-400 bg-blue-50 text-blue-900"
                      : completed
                        ? "border-green-300 bg-green-50 text-green-800"
                        : "border-[var(--border)] text-[var(--text-muted)]"
                  }`}
                >
                  {number}. {label}
                </li>
              );
            })}
          </ol>

          <div className="mt-3 flex flex-wrap gap-2">
            <Link
              href={officialExam?.terminalHref
                ? `${officialExam.terminalHref}?sensorId=${encodeURIComponent(scenario.targetSensorId)}`
                : "/student/terminal?id=" + encodeURIComponent(scenario.id) + "&sensorId=" + encodeURIComponent(scenario.targetSensorId)}
              className="inline-flex min-h-10 items-center rounded border border-[var(--border-strong)] bg-white px-4 text-sm font-semibold text-[var(--accent)] hover:bg-[var(--surface-muted)]"
            >
              Mở Terminal
            </Link>
            <button
              type="button"
              disabled={!hardwareAvailable || practice.pending || Boolean(practice.submissionId)}
              onClick={openHardwareDiagnosis}
              className="inline-flex min-h-10 items-center rounded bg-[var(--accent)] px-4 text-sm font-semibold text-white hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:bg-[var(--surface-muted)] disabled:text-[var(--text-muted)]"
            >
              Sơ đồ phần cứng
            </button>
          </div>
          {!hardwareAvailable && recording.phase !== "completed" ? (
            <p className="mt-2 text-xs text-[var(--text-muted)]">
              Hoàn tất phần Terminal trước khi mở sơ đồ phần cứng.
            </p>
          ) : null}
        </div>
      ) : null}

      {!officialScenario && storageError ? (
        <div
          role="status"
          className="mt-5 flex items-start gap-3 rounded border border-[#f59e0b] bg-[#fffbeb] p-3 text-[#78350f]"
        >
          <Warning aria-hidden className="mt-0.5 shrink-0" size={18} weight="fill" />
          <p className="text-sm leading-5">
            Dữ liệu lưu cục bộ có lỗi. Màn hình đang dùng kịch bản mẫu.
          </p>
        </div>
      ) : null}

      {officialError ? (
        <div role="alert" className="mt-5 rounded border border-[#fecaca] bg-[#fef2f2] px-4 py-3 text-sm text-[#991b1b]">{officialError}</div>
      ) : null}

      <div className="mt-6 overflow-hidden border-2 border-[#202a64] bg-[#8e9192] shadow-[var(--shadow-card)]">
        <QcmsToolbar
          activePanel={activePanel}
          onSelect={selectQcmsPanel}
          onExit={() => setShowExitConfirm(true)}
        />

        {activePanel === "sites" ? (
          <SiteMonitor
            scenario={scenario}
            groundStationsOpen={groundStationsOpen}
            onCloseGroundStations={() => setGroundStationsOpen(false)}
            onMonitoringOpened={recording.markQcmsMonitoringOpened}
          />
        ) : activePanel === "log" ? (
          <LogWindow scenario={scenario} onClose={showSitesPanel} />
        ) : activePanel === "replay" ? (
          <ReplayDialog onClose={showSitesPanel} />
        ) : (
          <GeneralSettingsDialog onClose={showSitesPanel} />
        )}
      </div>

      {showHardwareDiagnosis &&
      recording.phase === "hardware" &&
      scenario.hardwareFault ? (
        <HardwareDiagnosisWorkspace
          hardwareFault={scenario.hardwareFault}
          onClose={closeHardwareDiagnosis}
          onSubmit={(diagnosis) => {
            if (officialExam) {
              const state = useRecordingStore.getState();
              setOfficialSaving(true);
              setOfficialError(null);
              void completeExamAttemptItemAction(officialExam.attemptItemId, {
                result: {
                  moduleCode: "ads-b",
                  startedAt: officialExam.startedAt,
                  submittedAt: new Date().toISOString(),
                  selectedActions: state.selectedActions,
                  allActions: state.allActions,
                  authenticatedCorrectly: state.authenticatedCorrectly,
                  qcmsMonitoringOpened: state.qcmsMonitoringOpened,
                  diagnosedComponentIds: diagnosis.componentIds,
                  inspectedComponentIds: diagnosis.inspectedComponents,
                },
              }).then((result) => {
                setOfficialSaving(false);
                if (!result.ok) {
                  setOfficialError(result.message);
                  return;
                }
                closeHardwareDiagnosis();
                setOfficialSubmitted(true);
              });
              return;
            }
            useRecordingStore.setState({ diagnosedComponentIds: diagnosis.componentIds, inspectedComponentIds: diagnosis.inspectedComponents });
            closeHardwareDiagnosis();
            void practice.submit().then((id) => {
              if (id) recording.submitCombinedAttempt(
                scenario.expectedActions,
                scenario.hardwareFault?.faultyComponentIds ?? [],
                diagnosis.componentIds,
                diagnosis.inspectedComponents,
              );
            });
          }}
        />
      ) : null}

      {!officialExam && practice.pending ? <p role="status" className="mt-4">Đang nộp bài ôn tập…</p> : null}
      {!officialExam && recording.combinedGradingResult ? <p role="status" className="mt-4 text-sm text-[var(--text-secondary)]">Kết quả chấm ôn tập: {recording.combinedGradingResult.score}/100. Đây không phải điểm thi chính thức.</p> : null}

      {showExitConfirm ? (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-[#17212b]/55 p-4"
          role="presentation"
          onMouseDown={(event) => {
            if (event.currentTarget === event.target) setShowExitConfirm(false);
          }}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="qcms-exit-title"
            aria-describedby="qcms-exit-description"
            className="w-full max-w-md rounded-lg border border-[var(--border)] bg-white p-5 shadow-xl"
          >
            <h2
              id="qcms-exit-title"
              className="text-lg font-semibold text-[var(--text-primary)]"
            >
              Thoát QCMS?
            </h2>
            <p
              id="qcms-exit-description"
              className="mt-2 text-sm leading-6 text-[var(--text-secondary)]"
            >
              Đây là thao tác mô phỏng. Phiên thực hành và dữ liệu hiện tại sẽ
              được giữ nguyên.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowExitConfirm(false)}
                className="h-10 rounded border border-[var(--border-strong)] px-4 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-muted)]"
              >
                Không
              </button>
              <button
                type="button"
                onClick={() => setShowExitConfirm(false)}
                className="h-10 rounded bg-[var(--accent)] px-4 text-sm font-semibold text-white hover:bg-[var(--accent-hover)]"
              >
                Xác nhận mô phỏng
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {officialSaving ? <div role="status" aria-live="polite" className="fixed inset-x-0 bottom-4 z-[80] mx-auto w-fit rounded-md bg-[#172033] px-4 py-2 text-sm font-semibold text-white shadow-lg">Đang lưu bài thi...</div> : null}
    </section>
  );
}
