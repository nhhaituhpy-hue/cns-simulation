"use client";

import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { guideDvor1150 } from "@/lib/scenarios/guide-selex";
import { PracticeWorkspace } from "@/components/scenario/practice-workspace";
import { Dvor1150MenuBar } from "./pmdt-menu-bar";
import { Dvor1150LoginDialog } from "./pmdt-login-dialog";
import { Dvor1150ScreenRouter } from "./pmdt-screens";
import { Dvor1150Sidebar } from "./pmdt-sidebar";
import { Dvor1150StatusBar } from "./pmdt-status-bar";
import { Dvor1150TitleBar } from "./pmdt-title-bar";
import { Dvor1150SimulationParametersPanel } from "./pmdt-simulation-parameters";
import { Dvor1150ScenarioParametersPanel } from "./pmdt-scenario-parameters";
import { Dvor1150TrainingHud } from "./pmdt-training-hud";
import { type Dvor1150Attempt, useDvor1150PmdtStore } from "@/stores/dvor1150-pmdt-store";
import type { Dvor1150PmdtMode } from "@/lib/dvor1150";
import { Dvor1150ConfigPersistenceBoundary } from "@/components/simulator/simulator-config-persistence";
import { BackControl } from "@/components/ui/back-control";
import { ScenarioParametersRouteLoader } from "@/components/scenario/scenario-parameters-route-loader";
import { PracticeFeedbackButton } from "@/components/scenario/practice-feedback-button";
import { Dvor1150HardwareStage } from "./dvor1150-hardware-stage";
import { evaluateDvor1150Scenario } from "@/lib/dvor1150";
import { useScenarioExamResultReader, useScenarioExamSnapshot } from "@/components/scenario-exams/scenario-exam-snapshot-context";

export interface Dvor1150PmdtLayoutProps {
  mode?: Dvor1150PmdtMode;
  scenarioAuthoringEnabled?: boolean;
  sessionUserId?: string;
  leadingPanel?: ReactNode;
  sidePanel?: ReactNode;
}

export function Dvor1150PmdtLayout({
  mode = "preview",
  scenarioAuthoringEnabled = false,
  sessionUserId = "",
  leadingPanel,
  sidePanel,
}: Dvor1150PmdtLayoutProps) {
  const examSnapshot = useScenarioExamSnapshot();
  const attempt = useRef<Dvor1150Attempt | null>(null);
  const searchParams = useSearchParams();
  const requestedScenarioId = searchParams?.get("scenarioId")?.trim() ?? "";
  const requestedSessionKey = searchParams?.get("sessionKey")?.trim() ?? "";
  const practiceRequested = !examSnapshot && searchParams?.get("review") === "1" && Boolean(requestedScenarioId);
  const practiceRequestKey = `${requestedScenarioId}:${requestedSessionKey}`;
  const [loadedPractice, setLoadedPractice] = useState<{ requestKey: string; definitionId: string; membershipId?: string } | null>(null);
  const canAuthorScenario = scenarioAuthoringEnabled && !practiceRequested;
  useScenarioExamResultReader(() => {
    const state = useDvor1150PmdtStore.getState();
    if (!examSnapshot || !state.scenario.active || state.scenario.definition?.id !== examSnapshot.definition.id) return null;
    return { visitedViewIds: state.scenarioVisitedViewIds, acceptedActionControlIds: state.scenarioAcceptedActionControlIds,
      scenarioHardwareSelection: state.scenarioHardwareSelection, scenarioHardwareInspected: state.scenarioHardwareInspected,
      scenarioHardwareReasoning: state.scenarioHardwareReasoning, scenarioHardwareDispositionConfirmed: state.scenarioHardwareDispositionConfirmed,
      parameterChangeLogs: state.parameterChangeLogs,
      parameterEvidence: state.parameterEvidence,
      checkpoint: { config: state.config, configDraft: state.configDraft, configurationBackup: state.configurationBackup,
        configDirty: state.configDirty, needBackup: state.needBackup, scenarioStage: state.scenarioStage, diagnosticState: state.diagnosticState } };
  });
  const externalLeadingPanel = mode === "student" ? leadingPanel : null;
  const externalSidePanel = mode === "student" ? sidePanel : null;
  const hasExternalPanels = Boolean(externalLeadingPanel || externalSidePanel);
  const inlineSidePanel = mode === "student" ? null : sidePanel;
  const setMode = useDvor1150PmdtStore((state) => state.setMode);
  const loginOpen = useDvor1150PmdtStore((state) => state.loginDialogOpen);
  const shell = useRef<HTMLElement>(null);
  const capsLock = useDvor1150PmdtStore((state) => state.setCapsLock);
  const refreshClock = useDvor1150PmdtStore((state) => state.refreshClock);
  const noteActivity = useDvor1150PmdtStore((state) => state.noteActivity);
  const simulationParametersOpen = useDvor1150PmdtStore((state) => state.simulationParametersOpen);
  const scenarioParametersOpen = useDvor1150PmdtStore((state) => state.scenarioParametersOpen);
  const setScenarioParametersOpen = useDvor1150PmdtStore((state) => state.setScenarioParametersOpen);
  const setScenarioAuthoringEnabled = useDvor1150PmdtStore((state) => state.setScenarioAuthoringEnabled);
  const replaceScenarioDraft = useDvor1150PmdtStore((state) => state.replaceScenarioDraft);
  const initializeStudentScenario = useDvor1150PmdtStore((state) => state.initializeStudentScenario);
  const scenario = useDvor1150PmdtStore((state) => state.scenario);
  const restart = () => scenario.definition ? initializeStudentScenario(scenario.definition,
    attempt.current ? { ...attempt.current, restart: true } : undefined) : false;
  const practiceReady = practiceRequested && scenario.active && loadedPractice?.requestKey === practiceRequestKey && loadedPractice.definitionId === scenario.definition?.id;
  const getPracticePayload = () => {
    const state = useDvor1150PmdtStore.getState();
    return {
      visitedViewIds: state.scenarioVisitedViewIds,
      acceptedActionControlIds: state.scenarioAcceptedActionControlIds,
      scenarioHardwareSelection: state.scenarioHardwareSelection,
      scenarioHardwareInspected: state.scenarioHardwareInspected,
      scenarioHardwareReasoning: state.scenarioHardwareReasoning,
      scenarioHardwareDispositionConfirmed: state.scenarioHardwareDispositionConfirmed,
      parameterChangeLogs: state.parameterChangeLogs,
      parameterEvidence: state.parameterEvidence,
      checkpoint: {
        config: state.config,
        configDraft: state.configDraft,
        configurationBackup: state.configurationBackup,
        configDirty: state.configDirty,
        needBackup: state.needBackup,
        scenarioStage: state.scenarioStage,
        diagnosticState: state.diagnosticState,
      },
    };
  };

  const runtime = useDvor1150PmdtStore();
  const twoStageScenario = scenario.active && scenario.definition?.diagnosis?.disposition === "replace-module";
  const examEvaluation = (examSnapshot || practiceReady) && scenario.active ? evaluateDvor1150Scenario(scenario, runtime.derived, runtime.config, {
    visitedViewIds: runtime.scenarioVisitedViewIds, acceptedActionControlIds: runtime.scenarioAcceptedActionControlIds,
    selectedHardwareOccurrenceKeys: runtime.scenarioHardwareSelection, hardwareDispositionConfirmed: runtime.scenarioHardwareDispositionConfirmed,
  }) : null;

  useEffect(() => { setMode(mode); }, [mode, setMode]);
  useEffect(() => { setScenarioAuthoringEnabled(canAuthorScenario); }, [canAuthorScenario, setScenarioAuthoringEnabled]);
  useEffect(() => {
    refreshClock();
    const timer = window.setInterval(refreshClock, 1000);
    return () => window.clearInterval(timer);
  }, [refreshClock]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const { accessDialog, config, loginDialogOpen, simulationParametersOpen, scenarioParametersOpen } = useDvor1150PmdtStore.getState();
      if (loginDialogOpen || accessDialog || scenarioParametersOpen || !config.simulation.connected || event.ctrlKey || event.altKey || event.metaKey) return;
      if (!/^F[5-8]$/.test(event.key)) return;
      const scope = simulationParametersOpen ? ".dvor1150-simulation-parameters-panel" : ".pmdt-toolbar-actions";
      const button = shell.current?.querySelector<HTMLButtonElement>(`${scope} button[data-pmdt-key="${event.key}"]`);
      if (!button) return;
      event.preventDefault();
      if (event.key === "F8" && !button.disabled) button.focus();
      button.click();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  return <PracticeWorkspace
      enabled={practiceRequested}
      moduleId="dvor-1150"
      scenario={practiceReady && scenario.definition ? { id: scenario.definition.id, name: scenario.definition.name, description: scenario.definition.description, difficulty: scenario.definition.difficulty, membershipId: loadedPractice?.membershipId } : null}
      attemptKey={scenario.startedAt}
      guideRunId={runtime.parameterEvidence?.runId}
      getGuideStep={practiceReady ? () => guideDvor1150(useDvor1150PmdtStore.getState(), scenario) : undefined}
      getPayload={getPracticePayload}
      onRestart={restart}
      hardware={twoStageScenario ? {
        available: Boolean(examEvaluation?.pmdtComplete),
        reason: !examEvaluation?.pmdtComplete ? "Hoàn thành các checkpoint PMDT ở Bước 1 trước." : undefined,
        onOpen: () => runtime.setScenarioStage("hardware"),
      } : undefined}
    ><div className={`pmdt-classic-viewport ${hasExternalPanels ? "pmdt-classic-viewport--with-external-inspector" : ""} ${mode === "student" ? "pmdt-classic-viewport--legacy-dvor1150" : ""}`}>
    <Suspense fallback={null}>
      <ScenarioParametersRouteLoader
        moduleId="dvor-1150"
        enabled
        onLoaded={(definition, context) => {
          if (context.review) {
            attempt.current = {
              userId: examSnapshot?.sessionKey ?? sessionUserId,
              sessionKey: context.sessionKey ?? `practice:${context.membershipId ?? requestedScenarioId}`,
              revisionKey: context.revisionKey,
            };
            const started = initializeStudentScenario(definition, attempt.current);
            if (started && !examSnapshot) setLoadedPractice({ requestKey: practiceRequestKey, definitionId: definition.id, membershipId: context.membershipId });
            return started;
          }
          else {
            replaceScenarioDraft(definition);
            setScenarioParametersOpen(true);
          }
        }}
      />
    </Suspense>
    <div className="dvor1150-simulator-frame">
      {mode === "preview" || scenarioAuthoringEnabled || scenario.active ? <nav className="dvor1150-simulator-tools" aria-label="DVOR 1150 simulator tools">
        {mode === "preview" && !practiceRequested ? <BackControl href="/simulator" /> : null}
        {canAuthorScenario ? <button type="button" onClick={() => setScenarioParametersOpen(true)}>Scenario Parameters</button> : null}
        {canAuthorScenario ? <span className="dvor1150-scenario-role-badge">EXAMINER</span> : null}
        {!practiceRequested ? <Dvor1150TrainingHud examinerView={canAuthorScenario} /> : null}
        {!examSnapshot && !practiceRequested && scenario.active && scenario.definition ? (
          <PracticeFeedbackButton
            moduleId="dvor-1150"
            scenarioId={scenario.definition.id}
            scenarioName={scenario.definition.name}
            attemptKey={scenario.startedAt}
            onRestart={restart}
            getPayload={getPracticePayload}
          />
        ) : null}
        {examSnapshot && twoStageScenario ? <button type="button" disabled={!examEvaluation?.pmdtComplete} onClick={() => runtime.setScenarioStage("hardware")}>Tiếp tục: Xác định phần cứng</button> : null}
        {canAuthorScenario && scenario.active ? <span className="dvor1150-scenario-active-badge">Scenario active: {scenario.definition?.name}</span> : null}
      </nav> : null}
      <section ref={shell} className={`pmdt-classic-window dvor1150-pmdt-window ${inlineSidePanel ? "pmdt-classic-window--with-inspector" : "pmdt-classic-window--standard"}`} aria-label="DVOR 1150 PMDT Simulator"
        onKeyDown={(event) => { noteActivity(); capsLock(event.getModifierState("CapsLock")); }} onPointerDown={noteActivity} onPointerMove={noteActivity}>
        <div className="pmdt-titlebar-row"><Dvor1150TitleBar /></div>
        <div className="pmdt-menubar-row"><Dvor1150MenuBar /></div>
        <Dvor1150Sidebar />
        <main className="pmdt-classic-main">{loginOpen ? <div className="pmdt-prelogin-workspace" aria-hidden /> : <Dvor1150ScreenRouter />}</main>
        {inlineSidePanel ? <aside aria-label="Bảng thông tin simulator" className="pmdt-classic-inspector">{inlineSidePanel}</aside> : null}
        <div className="pmdt-statusbar-row"><Dvor1150StatusBar /></div>
        {simulationParametersOpen ? <Dvor1150SimulationParametersPanel /> : null}
        {canAuthorScenario && scenarioParametersOpen ? <Dvor1150ScenarioParametersPanel /> : null}
        <Dvor1150LoginDialog />
        {mode === "preview" && !practiceRequested ? <Dvor1150ConfigPersistenceBoundary /> : null}
      </section>
    </div>
    {externalLeadingPanel ? <aside aria-label="Nhật ký học viên" className="pmdt-classic-inspector pmdt-classic-inspector--external pmdt-classic-inspector--external-leading">{externalLeadingPanel}</aside> : null}
    {externalSidePanel ? <aside aria-label="Màn hình và thao tác đã ghi nhận" className="pmdt-classic-inspector pmdt-classic-inspector--external">{externalSidePanel}</aside> : null}
    {(examSnapshot || practiceReady) && twoStageScenario && runtime.scenarioStage === "hardware" ? <Dvor1150HardwareStage /> : null}
  </div></PracticeWorkspace>;
}
