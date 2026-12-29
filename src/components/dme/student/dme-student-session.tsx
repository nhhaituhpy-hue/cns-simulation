"use client";

import { BackControl } from "@/components/ui/back-control";
import { CheckCircle } from "@phosphor-icons/react/dist/csr/CheckCircle";
import { WarningCircle } from "@phosphor-icons/react/dist/csr/WarningCircle";
import Link from "next/link";
import { useEffect, useState } from "react";
import { HardwareDiagnosisStep } from "@/components/hardware/hardware-diagnosis-step";
import type { HardwareDiagnosisAnswer } from "@/lib/equipment-diagram-types";
import { completeExamAttemptItemAction } from "@/lib/exams/actions";
import type { OfficialExamScenarioContext } from "@/lib/exams/client-types";
import { evaluateDme1119aScenario } from "@/lib/dme1119a";
import type { DmeScenario } from "@/lib/dme-types";
import { scenarioResolutionFromEvaluation, type ScenarioResolutionCheck } from "@/lib/scenario-evidence";
import { DME_EQUIPMENT_DIAGRAMS } from "@/lib/dme-hardware-model";
import { useDmePmdtStore } from "@/stores/dme-pmdt-store";
import { useDmeScenarioStore } from "@/stores/dme-scenario-store";
import { useDmeSubmissionStore } from "@/stores/dme-submission-store";
import { PmdtLayout } from "../pmdt-layout";
import { DmeStudentActivity, DmeStudentConclusion, DmeStudentJournal } from "./dme-student-journal";

interface DmeStudentSessionProps {
  scenarioId: string;
  officialExam?: OfficialExamScenarioContext;
  officialScenario?: DmeScenario;
  identity: {
    userId: string;
    studentName: string;
    workUnit: string;
  };
}

interface ActiveIdentity {
  userId: string;
  studentName: string;
  workUnit: string;
  startedAt: string;
}

function buildResolution(
  state: ReturnType<typeof useDmePmdtStore.getState>,
  startedAt: string,
  submittedAt: string,
) {
  const evaluation = evaluateDme1119aScenario(state.scenario, state.data);
  const last = state.actionHistory.at(-1)?.after;
  const checks: ScenarioResolutionCheck[] = state.scenario.active
    ? evaluation.checks
    : [
      {
        id: "integral-monitor",
        label: "Integral Monitor",
        passed: last?.monitorIntegralNormal === true || state.data.monitors.integral.normal,
        detail: (last?.monitorIntegralNormal === true || state.data.monitors.integral.normal) ? "Normal" : "Alarm active or not verified",
      },
      {
        id: "standby-monitor",
        label: "Standby Monitor",
        passed: last?.monitorStandbyNormal === true || state.data.monitors.standby.normal,
        detail: (last?.monitorStandbyNormal === true || state.data.monitors.standby.normal) ? "Normal" : "Alarm active or not verified",
      },
      {
        id: "monitor-bypass",
        label: "Monitor Bypass",
        passed: (last?.monitorIntegralBypass === false && last?.monitorStandbyBypass === false)
          || (!state.data.monitors.integral.bypass && !state.data.monitors.standby.bypass),
        detail: ((last?.monitorIntegralBypass === false && last?.monitorStandbyBypass === false)
          || (!state.data.monitors.integral.bypass && !state.data.monitors.standby.bypass)) ? "Released" : "Bypass active",
      },
      {
        id: "action-history",
        label: "Recorded PMDT actions",
        passed: state.actionHistory.some((event) => event.kind !== "view"),
        detail: `${state.actionHistory.filter((event) => event.kind !== "view").length} technical action(s) recorded`,
      },
    ];
  return scenarioResolutionFromEvaluation({
    active: Boolean(state.scenarioId),
    solved: state.scenario.active ? evaluation.solved : checks.every((check) => check.passed),
    startedAt: state.scenario.startedAt ?? startedAt,
    checks,
    blockers: evaluation.blockers,
    now: submittedAt,
  });
}

export function DmeStudentSession({ scenarioId, identity: authIdentity, officialExam, officialScenario }: DmeStudentSessionProps) {
  const scenarios = useDmeScenarioStore((state) => state.scenarios);
  const isHydrated = useDmeScenarioStore((state) => state.isHydrated);
  const hydrateScenarios = useDmeScenarioStore((state) => state.hydrate);
  const hydrateSubmissions = useDmeSubmissionStore((state) => state.hydrate);
  const createSubmission = useDmeSubmissionStore((state) => state.createSubmission);
  const initializeSession = useDmePmdtStore((state) => state.initializeSession);
  const activeSessionMode = useDmePmdtStore((state) => state.mode);
  const activeScenarioId = useDmePmdtStore((state) => state.scenarioId);
  const activeSessionKey = useDmePmdtStore((state) => state.sessionKey);
  const activeUserId = useDmePmdtStore((state) => state.userId);
  const [startedAt] = useState(() => new Date().toISOString());
  const identity: ActiveIdentity = { ...authIdentity, startedAt: officialExam?.startedAt ?? startedAt };
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedId, setSubmittedId] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [stage, setStage] = useState<"pmdt" | "hardware">("pmdt");
  const scenario = officialScenario ?? scenarios.find((item) => item.id === scenarioId);
  const sessionInitialized =
    activeSessionMode === "student" &&
    activeScenarioId === scenarioId &&
    activeSessionKey === (officialExam?.sessionKey ?? scenarioId) &&
    activeUserId === authIdentity.userId;

  useEffect(() => {
    if (!officialScenario) void hydrateScenarios();
    if (!officialExam) void hydrateSubmissions();
  }, [hydrateScenarios, hydrateSubmissions, officialExam, officialScenario]);

  useEffect(() => {
    if (!scenario || sessionInitialized) return;
    initializeSession({
      mode: "student",
      scenarioId: scenario.id,
      sessionKey: officialExam?.sessionKey ?? scenario.id,
      revisionKey: officialExam?.sessionKey ?? scenario.id,
      userId: identity.userId,
      studentName: identity.studentName,
      workUnit: identity.workUnit,
      overrides: scenario.overrides,
      expectedCheckpoints: scenario.expectedCheckpoints,
    });
  }, [identity.studentName, identity.userId, identity.workUnit, initializeSession, officialExam?.sessionKey, scenario, sessionInitialized]);

  if (!officialScenario && !isHydrated) {
    return <div role="status" className="grid min-h-[calc(100dvh-4rem)] place-items-center bg-[var(--surface-muted)] text-sm text-[var(--text-secondary)]">Đang tải kịch bản DME…</div>;
  }

  if (!scenario) {
    return (
      <main className="grid min-h-[calc(100dvh-4rem)] place-items-center bg-[var(--surface-muted)] px-4">
        <div className="max-w-md rounded-xl border border-[var(--border)] bg-white p-8 text-center shadow-[var(--shadow-card)]">
          <WarningCircle aria-hidden size={38} className="mx-auto text-[#d97706]" />
          <h1 className="mt-4 text-xl font-bold text-[var(--text-primary)]">Không tìm thấy kịch bản DME</h1>
          <p className="mt-2 text-sm leading-6 text-[var(--text-secondary)]">Kịch bản có thể đã bị xóa hoặc đường dẫn không còn hợp lệ.</p>
          {officialExam ? (
            <Link href={officialExam.returnHref} className="mt-5 inline-flex h-10 items-center rounded bg-[var(--accent)] px-4 text-sm font-semibold text-white">Quay lại danh sách</Link>
          ) : <div className="mt-5"><BackControl href="/student/dme" /></div>}
        </div>
      </main>
    );
  }

  if (submittedId) {
    return (
      <main className="grid min-h-[calc(100dvh-4rem)] place-items-center bg-[var(--surface-muted)] px-4">
        <div className="max-w-lg rounded-xl border border-[var(--border)] bg-white p-8 text-center shadow-[var(--shadow-card)]">
          <CheckCircle aria-hidden size={44} weight="fill" className="mx-auto text-[#16a34a]" />
          <h1 className="mt-4 text-2xl font-bold text-[var(--text-primary)]">Đã nộp bài DME</h1>
          <p className="mt-3 text-sm leading-6 text-[var(--text-secondary)]">Bài làm đã được lưu để giám khảo đọc nhật ký thao tác, nhận xét câu trả lời và nhập điểm chính thức.</p>
          <p className="mt-3 font-mono text-xs text-[var(--text-muted)]">Mã bài nộp: {submittedId}</p>
          {officialExam ? (
            <Link href={officialExam.returnHref} className="mt-6 inline-flex h-10 items-center rounded bg-[var(--accent)] px-4 text-sm font-semibold text-white">Về tiến độ môn thi</Link>
          ) : <div className="mt-6"><BackControl href="/student/dme" /></div>}
        </div>
      </main>
    );
  }

  if (!sessionInitialized) {
    return <div role="status" className="grid min-h-[calc(100dvh-4rem)] place-items-center bg-[var(--surface-muted)] text-sm text-[var(--text-secondary)]">Đang chuẩn bị phiên thực hành DME…</div>;
  }

  async function submit(hardwareAnswer?: HardwareDiagnosisAnswer) {
    if (!scenario) return;
    setIsSubmitting(true);
    setSubmitError(null);
    const state = useDmePmdtStore.getState();
    const submittedAt = new Date().toISOString();
    const resolution = buildResolution(state, identity.startedAt, submittedAt);
    if (officialExam) {
      const result = await completeExamAttemptItemAction(officialExam.attemptItemId, {
        result: {
          moduleCode: "dme",
          startedAt: identity.startedAt,
          submittedAt,
          events: state.attemptEvents,
          actionHistory: state.actionHistory,
          resolution,
          answer: state.answer,
          ...(hardwareAnswer ? { hardwareAnswer } : {}),
        },
      });
      if (!result.ok) {
        setSubmitError(result.message);
        setIsSubmitting(false);
        return;
      }
      setSubmittedId(officialExam.attemptItemId);
      setIsSubmitting(false);
      return;
    }
    const submission = await createSubmission({
      scenarioId: scenario.id,
      userId: identity.userId,
      studentName: identity.studentName,
      workUnit: identity.workUnit,
      status: "submitted",
      startedAt: identity.startedAt,
      submittedAt,
      events: state.attemptEvents,
      actionHistory: state.actionHistory,
      resolution,
      answer: state.answer,
      ...(hardwareAnswer ? { hardwareAnswer } : {}),
    });
    setSubmittedId(submission.id);
    setIsSubmitting(false);
  }

  if (stage === "hardware" && scenario.hardwareTask) {
    return (
      <HardwareDiagnosisStep
        equipmentName="DME"
        scenarioTitle={scenario.title}
        diagrams={DME_EQUIPMENT_DIAGRAMS}
        isSubmitting={isSubmitting}
        onBack={() => setStage("pmdt")}
        onSubmit={submit}
        backLabel="Quay lại Bước 1 - Kiểm tra PMDT"
        studentActionButtons
        additionalConclusion={<DmeStudentConclusion />}
      />
    );
  }

  return (
    <div className="bg-[var(--cns-surface-card)]">
      {submitError ? <div role="alert" className="min-w-[1024px] border-b border-red-800 bg-red-950 px-4 py-2 text-sm text-red-100">{submitError}</div> : null}
      <div className="min-w-[1024px] border-b border-[var(--cns-border-subtle)] bg-[#111827] px-4 py-2 text-center text-xs text-[#cbd5e1]">
        {!officialExam && <span className="mr-3 inline-flex align-middle"><BackControl href="/student/dme" /></span>}
        <span className="font-bold text-white">{scenario.title}</span>
        <span className="mx-2 text-[#475569]">|</span>
        <span>{identity.studentName} | {identity.workUnit}</span>
      </div>
      <PmdtLayout
        mode="student"
        leadingPanel={<DmeStudentJournal scenario={scenario} showConclusion />}
        sidePanel={<DmeStudentActivity isSubmitting={isSubmitting} onSubmit={submit} onContinue={scenario.hardwareTask ? () => setStage("hardware") : undefined} />}
      />
    </div>
  );
}

