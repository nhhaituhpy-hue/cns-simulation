import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { evaluateScenarioExamResult } from "@/lib/scenario-exams/evaluation";
import { dvor1150HardwareOccurrenceKey } from "@/modules/devices/dvor-1150/block-diagram-data";
import { dvorHardwareOccurrenceKey } from "@/modules/devices/dvor-1150a/block-diagram-data";
import { dme1119aHardwareOccurrenceKey } from "@/modules/devices/dme-1119a/block-diagram-data";
import type { PracticeWorkspaceProps } from "@/components/scenario/practice-workspace";
import { Dvor1150StudentSession } from "@/components/dvor1150/student/dvor1150-student-session";
import { Dvor1150PmdtLayout } from "@/components/dvor1150/pmdt-layout";
import { PmdtLayout as VorLayout } from "@/components/vor/pmdt-layout";
import { PmdtLayout as DmeLayout } from "@/components/dme/pmdt-layout";
import { useDvor1150PmdtStore } from "@/stores/dvor1150-pmdt-store";
import { useVorPmdtStore } from "@/stores/vor-pmdt-store";
import { useDmePmdtStore } from "@/stores/dme-pmdt-store";
import { createTemplateDefinition } from "@/lib/ai/scenario-generation/capabilities";

const harness = vi.hoisted(() => ({ query: "review=1&scenarioId=published-row", props: null as PracticeWorkspaceProps | null, snapshot: null as unknown }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(harness.query), usePathname: () => "/simulator/test", useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }) }));
vi.mock("@/components/scenario-exams/scenario-exam-snapshot-context", () => ({ useScenarioExamSnapshot: () => harness.snapshot, useScenarioExamAnswer: () => null, useScenarioExamResultReader: () => undefined }));
vi.mock("@/components/scenario/practice-workspace", () => ({ usePracticeLocked: () => false, PracticeWorkspace: (props: PracticeWorkspaceProps) => { harness.props = props; return <div>{props.enabled && props.scenario ? <aside aria-label="Practice shell"><h1>{props.scenario.name}</h1><p>{props.scenario.description}</p><button disabled={!props.hardware?.available} onClick={props.hardware?.onOpen}>Bước 2 · Xác định phần cứng</button><button>Nộp bài và nhận đánh giá</button></aside> : null}{props.children}</div>; } }));
vi.mock("@/components/scenario/practice-ai-feedback-button", () => ({ PracticeAiFeedbackButton: () => <button>Legacy feedback</button> }));
vi.mock("@/components/simulator/simulator-config-persistence", () => ({ SimulatorConfigPersistence: () => <span>Free profile persistence</span>, Dvor1150ConfigPersistenceBoundary: () => <span>Free profile persistence</span> }));
vi.mock("@/components/scenario/scenario-session-persistence", () => ({ VorScenarioSessionPersistence: () => null, DmeScenarioSessionPersistence: () => null }));
const variants = [
  { id: "dvor-1150" as const, render: () => <Dvor1150PmdtLayout scenarioAuthoringEnabled />, store: useDvor1150PmdtStore },
  { id: "dvor-1150a" as const, render: () => <VorLayout simulatorId="dvor-1150a" scenarioAuthoringEnabled />, store: useVorPmdtStore },
  { id: "dme-1119a" as const, render: () => <DmeLayout simulatorId="dme-1119a" scenarioAuthoringEnabled />, store: useDmePmdtStore },
];
beforeEach(() => { harness.query = "review=1&scenarioId=published-row"; harness.props = null; harness.snapshot = null; useDvor1150PmdtStore.getState().reset(); useVorPmdtStore.getState().reset(); useDmePmdtStore.getState().reset(); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });
describe("SELEX native practice registration", () => {
  it("lets a standalone DVOR 1150 student finish software recovery directly from PMDT", async () => {
    harness.query = "";
    render(<Dvor1150StudentSession scenarioId="carrier-9960" identity={{ studentName: "Học viên", workUnit: "Trạm" }} />);
    await screen.findByText("Nhật ký học viên");
    act(() => {
      const state = useDvor1150PmdtStore.getState();
      expect(state.login("SEC3", "THREE")).toBe(true);
      state.openView("tx-data", "tx-data-tx1", ["Transmitters"]);
      state.openView("monitor-data", "monitor-integrity", ["Monitors"]);
      state.openView("diagnostics", "diagnostics-power-up", ["Diagnostics"]);
      state.setConfigValue("transmitters.tx1.nominal.outputPower", 100);
      expect(state.applyConfigChanges()).toBe(true);
      expect(state.setMonitorBypass("mon1", false)).toBe(true);
    });
    expect(screen.getByText("SOLVED")).toBeVisible();
    expect(screen.queryByRole("button", { name: /Xác định phần cứng/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Hoàn thành kịch bản" }));
    expect(screen.getByText("Đã hoàn thành kịch bản DVOR 1150")).toBeVisible();
    expect(screen.queryByText(/xác định phần cứng/i)).not.toBeInTheDocument();
  });

  it.each(variants)("keeps software-adjustment $id in PMDT without a second step", async variant => {
    const definition = createTemplateDefinition(variant.id, variant.id === "dme-1119a" ? "tx1-delay-drift" : variant.id === "dvor-1150a" ? "monitor-1-calibration" : "carrier-9960");
    expect(definition).toMatchObject({ diagnosis: { disposition: "software-adjustment" } });
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ id: "published-row", moduleId: variant.id, revision: 2, definition })));
    render(variant.render());
    await screen.findByLabelText("Practice shell");
    expect(harness.props?.hardware).toBeUndefined();
  });

  it.each(variants)("registers no hardware action for PMDT-only $id", async variant => {
    const definition = createTemplateDefinition(variant.id, variant.id === "dme-1119a" ? "tx1-delay-drift" : "carrier-9960");
    if ("diagnosis" in definition) delete definition.diagnosis;
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ id: "published-row", moduleId: variant.id, revision: 2, definition })));
    render(variant.render());
    await screen.findByLabelText("Practice shell");
    expect(harness.props?.hardware).toBeUndefined();
  });

  it.each(variants)("registers $id metadata, native evidence and one shell submit only after published load", async variant => {
    const definition = createTemplateDefinition(variant.id, variant.id === "dme-1119a" ? "tx1-delay-drift" : "carrier-9960");
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ id: "published-row", moduleId: variant.id, revision: 2, definition })));
    const view = render(variant.render());
    const nativeWindow = view.container.querySelector(".pmdt-classic-window");
    expect(screen.queryByLabelText("Practice shell")).not.toBeInTheDocument();
    expect(await screen.findByLabelText("Practice shell")).toHaveTextContent(definition.description);
    expect(harness.props?.scenario).toMatchObject({ id: definition.id, name: definition.name, description: definition.description });
    expect(harness.props?.attemptKey).toBe(variant.id === "dvor-1150a" ? useVorPmdtStore.getState().scenario.runId : variant.store.getState().scenario.startedAt);
    expect(view.container.querySelector(".pmdt-classic-window")).toBe(nativeWindow);
    expect(screen.getAllByRole("button", { name: /Nộp bài/ })).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Legacy feedback" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Scenario Parameters" })).not.toBeInTheDocument();
    expect(screen.queryByText("Free profile persistence")).not.toBeInTheDocument();
    const state = variant.store.getState();
    expect(harness.props?.getPayload()).toMatchObject({ scenarioHardwareSelection: state.scenarioHardwareSelection, scenarioHardwareInspected: state.scenarioHardwareInspected, scenarioHardwareReasoning: state.scenarioHardwareReasoning, scenarioHardwareDispositionConfirmed: state.scenarioHardwareDispositionConfirmed, checkpoint: { scenarioStage: state.scenarioStage } });
    harness.query = "review=1&scenarioId=another-row";
    vi.mocked(fetch).mockResolvedValue(new Response("{}", { status: 404 }));
    view.rerender(variant.render());
    await act(async () => {});
    expect(screen.queryByLabelText("Practice shell")).not.toBeInTheDocument();
  });

  it.each(variants)("opens $id real native hardware only after native PMDT evidence and preserves the hardware payload", async variant => {
    if (variant.id === "dme-1119a") {
      const proto = HTMLDialogElement.prototype;
      const old = Object.getOwnPropertyDescriptor(proto, "showModal");
      Object.defineProperty(proto, "showModal", { configurable: true, value(this: HTMLDialogElement) { this.open = true; } });
      onTestFinished(() => {
        if (old) Object.defineProperty(proto, "showModal", old);
        else Reflect.deleteProperty(proto, "showModal");
      });
    }
    const template = variant.id === "dme-1119a" ? "tx1-hpa-changeover" : variant.id === "dvor-1150a" ? "audio-generator-tx1" : "transmitter-1-fault";
    const definition = createTemplateDefinition(variant.id, template);
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ id: "published-row", membershipId: "published-membership", moduleId: variant.id, revision: 2, definition })));
    const view = render(variant.render());
    await screen.findByLabelText("Practice shell");
    expect(screen.getByRole("button", { name: /Bước 2/ })).toBeDisabled();
    if (variant.id !== "dvor-1150a") vi.useFakeTimers({ toFake: ["Date"] });
    act(() => {
      if (variant.id === "dvor-1150") {
        const state = useDvor1150PmdtStore.getState();
        expect(state.login("SEC3", "THREE")).toBe(true);
        state.openView("tx-data", "tx-data-tx1", ["Transmitters", "Data"]);
        state.openView("monitor-data", "monitor-integrity", ["Monitors", "Data"]);
        state.openView("diagnostics", "diagnostics-fault-isolation", ["Diagnostics"]);
        expect(state.runDiagnostics("full")).toBe(true);
        expect(state.setTransmitterMode("tx2", "main")).toBe(true);
      } else if (variant.id === "dvor-1150a") {
        const state = useVorPmdtStore.getState();
        expect(state.login("SEC3", "THREE")).toBe(true);
        state.openView("tx-data", "tx-status-1", ["Transmitters", "Status"], "Transmitter Status");
        state.openView("diagnostics", "diagnostics-power-up", ["Diagnostics"], "Power Up Results");
        state.openView("diagnostics", "diagnostics-fault-isolation", ["Diagnostics"], "Fault Isolation");
        expect(state.runDiagnostics("full")).toBe(true);
        expect(state.setTransmitterMode("tx2", "main")).toBe(true);
      } else {
        const state = useDmePmdtStore.getState();
        expect(state.login("SEC3", "THREE")).toBe(true);
        state.openView("tx-data", "tx-data-main", ["Transmitters", "Data"], "Transmitter Data");
        state.openView("diagnostics", "diagnostics-fault-isolation", ["Diagnostics"], "Fault Isolation");
        expect(state.runDiagnostics("full")).toBe(true);
        expect(state.executeRmsCommand("tx-command-transfer")).toBe(true);
      }
    });
    if (variant.id === "dme-1119a") {
      expect(screen.getByRole("button", { name: /Bước 2/ })).toBeDisabled();
      vi.setSystemTime(Date.now() + 60_000);
      act(() => useDmePmdtStore.getState().refreshClock());
      vi.useRealTimers();
    }
    if (variant.id === "dvor-1150") {
      expect(screen.getByRole("button", { name: /Bước 2/ })).toBeDisabled();
      vi.setSystemTime(Date.now() + 8000);
      act(() => useDvor1150PmdtStore.getState().refreshClock());
      vi.useRealTimers();
    }
    expect(screen.getByRole("button", { name: /Bước 2/ })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: /Bước 2/ }));
    expect(await screen.findByRole("heading", { name: `Sơ đồ khối ${variant.id === "dvor-1150" ? "DVOR 1150" : variant.id === "dvor-1150a" ? "DVOR 1150A" : "DME 1119A"}` })).toBeInTheDocument();
    if (!("diagnosis" in definition) || !definition.diagnosis) throw new Error("Missing native diagnosis");
    const stage = screen.getByRole("heading", { name: "Kết luận Bước 2" }).parentElement!;
    if (variant.id === "dme-1119a") {
      expect(stage.closest("dialog")).toHaveAttribute("aria-label", "Xác định phần cứng DME 1119A");
      expect(screen.getByText("Periodic Fault Isolation Results").parentElement).not.toHaveTextContent("No Fault Found");
    }
    expect(stage).not.toHaveTextContent(definition.diagnosis.faultSummary);
    expect(stage).not.toHaveTextContent(definition.diagnosis.diagnosticResult);
    expect(stage).toHaveTextContent("Chọn khối/card và vị trí trên sơ đồ");
    expect(variant.store.getState().scenarioStage).toBe("hardware");
    act(() => { variant.store.getState().setScenarioHardwareReasoning("Native hardware reasoning"); });
    expect(harness.props?.getPayload()).toMatchObject({ scenarioHardwareReasoning: "Native hardware reasoning", checkpoint: { scenarioStage: "hardware" } });
    expect(harness.props?.scenario).toMatchObject({ membershipId: "published-membership" });
    const score = () => evaluateScenarioExamResult(variant.id, definition, harness.props!.getPayload());
    const target = variant.id === "dvor-1150"
      ? dvor1150HardwareOccurrenceKey(useDvor1150PmdtStore.getState().scenario.definition!.diagnosis!.expectedHardware[0])
      : variant.id === "dvor-1150a"
        ? dvorHardwareOccurrenceKey(useVorPmdtStore.getState().scenario.definition!.diagnosis!.expectedHardware[0])
        : dme1119aHardwareOccurrenceKey(useDmePmdtStore.getState().scenario.definition!.diagnosis!.expectedHardware[0]);
    act(() => variant.store.getState().inspectScenarioHardware(target));
    expect(score()).toMatchObject({ pmdtComplete: true, hardwareComplete: false, solved: false });
    act(() => variant.store.getState().toggleScenarioHardware(target));
    expect(score()).toMatchObject({ pmdtComplete: true, hardwareComplete: true, solved: true });
    act(() => variant.store.getState().toggleScenarioHardware("extra-card"));
    expect(score().solved).toBe(false);
    act(() => {
      variant.store.getState().toggleScenarioHardware("extra-card");
      if (variant.id === "dvor-1150") useDvor1150PmdtStore.setState({ scenarioVisitedViewIds: [] });
      else if (variant.id === "dvor-1150a") useVorPmdtStore.setState({ attemptEvents: [] });
      else useDmePmdtStore.setState({ attemptEvents: [] });
    });
    expect(score()).toMatchObject({ pmdtComplete: false, hardwareComplete: true, solved: false });
    fireEvent.click(screen.getByRole("button", { name: "Hoàn thành kịch bản" }));
    expect(variant.store.getState().scenarioStage).not.toBe("complete");
    harness.query = "review=1&scenarioId=failed-next-row";
    vi.mocked(fetch).mockResolvedValue(new Response("{}", { status: 404 }));
    view.rerender(variant.render());
    await act(async () => {});
    expect(screen.queryAllByRole("heading", { name: /Sơ đồ khối/ })).toHaveLength(0);
    expect(harness.props?.enabled).toBe(true);
    expect(harness.props?.scenario).toBeNull();
  });

  it.each(variants)("does not expose $id practice tutoring or submit inside the official snapshot path", async variant => {
    const definition = createTemplateDefinition(variant.id, variant.id === "dme-1119a" ? "tx1-delay-drift" : "carrier-9960");
    harness.snapshot = { moduleId: variant.id, definition, sessionKey: "official-session", revisionKey: "official-revision" };
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    await act(async () => { render(variant.render()); });
    expect(screen.queryByLabelText("Practice shell")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Nộp bài|Legacy feedback/ })).not.toBeInTheDocument();
    expect(harness.props?.enabled).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
