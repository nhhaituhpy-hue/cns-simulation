"use client";

import { ArrowSquareOut } from "@phosphor-icons/react/dist/csr/ArrowSquareOut";
import { BackControl } from "@/components/ui/back-control";
import { CheckCircle } from "@phosphor-icons/react/dist/csr/CheckCircle";
import { DownloadSimple } from "@phosphor-icons/react/dist/csr/DownloadSimple";
import { PencilSimple } from "@phosphor-icons/react/dist/csr/PencilSimple";
import { CaretDown } from "@phosphor-icons/react/dist/csr/CaretDown";
import { CaretRight } from "@phosphor-icons/react/dist/csr/CaretRight";
import { Trash } from "@phosphor-icons/react/dist/csr/Trash";
import { WarningCircle } from "@phosphor-icons/react/dist/csr/WarningCircle";
import styles from "@/components/scenario/scenario-list.module.css";
import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import { getSimulatorModule } from "@/modules/core/registry";
import type { SimulatorModuleDefinition } from "@/modules/core/types";
import {
  getScenarioParametersModule,
  parseScenarioParameters,
  scenarioParametersMetadata,
  type ScenarioParametersModuleId,
} from "@/lib/scenario-parameters";
import type { StoredScenarioParameters } from "@/lib/scenario-parameters-storage";
import { GuidedScenarioDialog } from "./guided-scenario-dialog";
import {
  ScenarioLibraryControls,
  ScenarioLibraryColumnHeaders,
  ScenarioLibraryCells,
  ScenarioLibraryStatus,
  useScenarioLibraryBusy,
} from "@/components/scenario/scenario-library-controls";
import {
  Button,
  ButtonLink,
  DifficultyBadge,
  StatusSavedBadge,
} from "@/components/ui/button";

type ScenarioDifficulty = "basic" | "intermediate" | "advanced";

type QuickEditDraft = {
  moduleId: ScenarioParametersModuleId;
  scenarioId: string;
  name: string;
  description: string;
  difficulty: ScenarioDifficulty;
};

function formatDate(value: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat("vi-VN", {
        dateStyle: "short",
        timeStyle: "short",
      }).format(date);
}

function moduleStatus(module: SimulatorModuleDefinition) {
  const status = module.trainingStatus ?? module.status;
  return status === "available" ? "Sẵn sàng" : "Đang chuẩn bị";
}

function responseMessage(response: Response, fallback: string) {
  return response
    .json()
    .then((payload: unknown) => {
      if (
        payload &&
        typeof payload === "object" &&
        "error" in payload &&
        typeof payload.error === "string"
      ) {
        return payload.error;
      }
      return fallback;
    })
    .catch(() => fallback);
}

export function ScenarioManagementWorkspace({
  moduleId,
}: {
  moduleId: ScenarioParametersModuleId;
}) {
  return <DeviceScenarioWorkspace key={moduleId} moduleId={moduleId} />;
}

function DeviceScenarioWorkspace({ moduleId }: { moduleId: ScenarioParametersModuleId }) {
  const simulatorModule = getSimulatorModule(moduleId)!;
  const scenarioModule = getScenarioParametersModule(moduleId);
  if (!scenarioModule) {
    throw new Error(`Unsupported Scenario Parameters module: ${moduleId}.`);
  }

  const importInputRefs = useRef<
    Partial<Record<ScenarioParametersModuleId, HTMLInputElement | null>>
  >({});
  const [scenarios, setScenarios] = useState<StoredScenarioParameters[]>([]);
  const [editing, setEditing] = useState<StoredScenarioParameters | null | undefined>(undefined);
  const [expandedScenarioIds, setExpandedScenarioIds] = useState<string[]>([]);
  const [quickEditDraft, setQuickEditDraft] = useState<QuickEditDraft | null>(
    null,
  );
  const [isLoading, setIsLoading] = useState(true);
  const [busyModuleId, setBusyModuleId] =
    useState<ScenarioParametersModuleId | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [loadError, setLoadError] = useState(false);
  const request = useRef<AbortController | null>(null);
  const loadScenarios = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const { signal } = controller;
    setIsLoading(true);
    setLoadError(false);
    setError(null);
    try {
      const response = await fetch(`/api/scenario-parameters?moduleId=${encodeURIComponent(moduleId)}`, {
        cache: "no-store", signal,
      });
      if (!response.ok) throw new Error("List unavailable");
      const payload: unknown = await response.json();
      if (!Array.isArray(payload) || payload.some(row => !row || typeof row.id !== "string" || typeof row.moduleId !== "string")) {
        throw new Error("Invalid scenario list");
      }
      if (!signal.aborted) setScenarios(payload as StoredScenarioParameters[]);
    } catch {
      if (!signal.aborted) setLoadError(true);
    } finally {
      if (!signal.aborted) setIsLoading(false);
    }
  }, [moduleId]);

  useEffect(() => {
    void loadScenarios();
    return () => request.current?.abort();
  }, [loadScenarios]);

  const moduleScenarios = scenarios.filter(
    (scenario) => scenario.moduleId === moduleId,
  );

  async function importScenario(
    moduleId: ScenarioParametersModuleId,
    event: ChangeEvent<HTMLInputElement>,
  ) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;

    setBusyModuleId(moduleId);
    setError(null);
    setNotice(null);
    try {
      if (file.size > 750_000)
        throw new Error("File JSON không được vượt quá 750 KB.");
      const raw = JSON.parse(await file.text()) as unknown;
      const definition = parseScenarioParameters(moduleId, raw);
      const scenarioModule = getScenarioParametersModule(moduleId);
      if (!definition) {
        throw new Error(
          `JSON không đúng schema Scenario Parameters của ${scenarioModule?.label ?? moduleId}.`,
        );
      }
      const response = await fetch("/api/scenario-parameters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          moduleId,
          definition,
          sourceFileName: file.name,
        }),
      });
      if (!response.ok) {
        setError(await responseMessage(response, "Không thể lưu kịch bản."));
        return;
      }
      const metadata = scenarioParametersMetadata(definition);
      setNotice(
        `Đã thêm “${metadata.name}” vào ${scenarioModule?.label ?? moduleId}. Nếu trùng mã, bản ghi cũ đã được cập nhật.`,
      );
      await loadScenarios();
    } catch (importError) {
      setError(
        importError instanceof Error
          ? importError.message
          : "File JSON không thể import.",
      );
    } finally {
      setBusyModuleId(null);
    }
  }

  function toggleScenario(scenarioId: string) {
    setExpandedScenarioIds((current) =>
      current.includes(scenarioId)
        ? current.filter((id) => id !== scenarioId)
        : [...current, scenarioId],
    );
  }

  function startQuickEdit(
    moduleId: ScenarioParametersModuleId,
    scenario: StoredScenarioParameters,
  ) {
    setExpandedScenarioIds((current) =>
      current.includes(scenario.id) ? current : [...current, scenario.id],
    );
    setQuickEditDraft({
      moduleId,
      scenarioId: scenario.id,
      name: scenario.name,
      description: scenario.description,
      difficulty: ["basic", "intermediate", "advanced"].includes(
        scenario.difficulty,
      )
        ? (scenario.difficulty as ScenarioDifficulty)
        : "basic",
    });
    setError(null);
    setNotice(null);
  }

  function cancelQuickEdit() {
    setQuickEditDraft(null);
  }

  async function saveQuickEdit() {
    if (!quickEditDraft) return;
    const existing = scenarios.find(
      (scenario) => scenario.id === quickEditDraft.scenarioId,
    );
    if (!existing) {
      setError("Không tìm thấy kịch bản cần sửa. Hãy tải lại danh sách.");
      setQuickEditDraft(null);
      return;
    }
    const name = quickEditDraft.name.trim();
    if (name.length < 3) {
      setError("Tên kịch bản phải có ít nhất 3 ký tự.");
      return;
    }

    setBusyModuleId(quickEditDraft.moduleId);
    setError(null);
    setNotice(null);
    try {
      const definition = structuredClone(existing.definition);
      definition.name = name;
      definition.description = quickEditDraft.description.trim();
      definition.difficulty = quickEditDraft.difficulty;
      const response = await fetch("/api/scenario-parameters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            moduleId: quickEditDraft.moduleId,
            definition,
            sourceFileName: existing.sourceFileName,
            ...(existing.revision !== undefined ? { expectedRevision: existing.revision } : {}),
          }),
      });
      if (!response.ok) {
        setError(
          await responseMessage(response, "Không thể lưu thay đổi kịch bản."),
        );
        return;
      }
      setQuickEditDraft(null);
      setNotice(`Đã lưu thay đổi cho “${name}”.`);
      await loadScenarios();
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Không thể lưu thay đổi kịch bản.",
      );
    } finally {
      setBusyModuleId(null);
    }
  }

  function downloadScenario(scenario: StoredScenarioParameters) {
    const blob = new Blob([JSON.stringify(scenario.definition, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${scenario.scenarioId}.json`;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  async function deleteScenario(scenario: StoredScenarioParameters) {
    if (
      !window.confirm(
        `Xóa kịch bản “${scenario.name}” (${scenario.scenarioId})?`,
      )
    )
      return;
    setError(null);
    setNotice(null);
    setBusyModuleId(scenario.moduleId);
    try {
      const response = await fetch(
        `/api/scenario-parameters?id=${encodeURIComponent(scenario.id)}`,
        { method: "DELETE" },
      );
      if (!response.ok) {
        setError(await responseMessage(response, "Không thể xóa kịch bản."));
        return;
      }
      setScenarios((current) =>
        current.filter((item) => item.id !== scenario.id),
      );
      setExpandedScenarioIds((current) =>
        current.filter((id) => id !== scenario.id),
      );
      setNotice(`Đã xóa “${scenario.name}”.`);
    } catch (deleteError) {
      setError(
        deleteError instanceof Error
          ? deleteError.message
          : "Không thể xóa kịch bản.",
      );
    } finally {
      setBusyModuleId(null);
    }
  }

  return (
    <div className="cns-grid-canvas">
    <main className="mx-auto w-full max-w-[1280px] px-4 py-8 sm:px-6 lg:px-8">
      <header className="pb-6">
        <nav aria-label="Đường dẫn kịch bản" className="mb-5">
          <BackControl href="/authoring" />
        </nav>
        <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--cns-text-secondary)]">
          Kịch bản
        </p>
        <h1 className="mt-2 text-[28px] sm:text-[30px] font-semibold tracking-[-0.01em] text-[var(--cns-text-primary)] leading-[1.3]">
          {simulatorModule.shortName}
        </h1>
      </header>

      {error ? (
        <div
          role="alert"
          className="mt-5 flex items-start gap-2.5 rounded-[8px] border border-[var(--color-danger-border)] bg-[var(--color-danger-muted)] px-4 py-3 text-[13px] leading-5 text-[var(--color-danger)]"
        >
          <WarningCircle aria-hidden size={18} className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}
      {notice ? (
        <div
          role="status"
          className="mt-5 flex items-start gap-2.5 rounded-[8px] border border-[rgba(34,197,94,0.3)] bg-[rgba(34,197,94,0.1)] px-4 py-3 text-[13px] leading-5 text-emerald-900"
        >
          <CheckCircle aria-hidden size={18} className="mt-0.5 shrink-0" />
          <span>{notice}</span>
        </div>
      ) : null}

      <section aria-label="Tạo kịch bản">
        <Button variant="primary" disabled={busyModuleId !== null} onClick={() => setEditing(null)}>Tạo kịch bản</Button>
      </section>
      {editing !== undefined && <GuidedScenarioDialog key={moduleId} moduleId={moduleId} source={editing} onClose={() => setEditing(undefined)} onSaved={(name) => {
        setEditing(undefined);
        setNotice(`Đã lưu “${name}”. Thư viện Ôn tập và Kiểm tra không thay đổi.`);
        void loadScenarios();
      }} />}
      {loadError ? (
        <div role="alert" className="mt-6 flex flex-wrap items-center gap-3 rounded-lg border border-[var(--color-danger-border)] bg-white px-4 py-3 text-sm text-[var(--color-danger)]">
          <span>Không thể tải danh sách kịch bản {simulatorModule.shortName}.</span>
          <Button variant="primary" onClick={() => void loadScenarios()}>Thử lại</Button>
        </div>
      ) : <ScenarioLibraryControls key={`libraries-${moduleId}`} moduleId={moduleId} scenarios={scenarios} disabled={isLoading || busyModuleId !== null} sourcesPending={isLoading}>

      <div className="mt-6 overflow-hidden rounded-[12px] border border-[var(--cns-border-subtle)] bg-[var(--cns-surface-card)] shadow-sm">
        <div className="overflow-x-auto" role="region" aria-label="Danh sách kịch bản" tabIndex={0}>
          <table className="w-full min-w-[960px] border-collapse text-left text-[13px]">
            <caption className="sr-only">
              Danh sách Scenario Parameters {simulatorModule.shortName}
            </caption>
            <thead className="border-b border-[var(--cns-divider)] bg-[var(--cns-surface-table-header)] text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--cns-text-secondary)]">
              <tr>
                <th scope="col" className="px-6 py-3">
                  Kịch bản
                </th>
                <th scope="col" className="w-28 px-4 py-3">
                  Độ khó
                </th>
                <th scope="col" className="w-36 px-4 py-3">
                  Cập nhật
                </th>
                <th scope="col" className="w-28 px-4 py-3">
                  Trạng thái
                </th>
                <ScenarioLibraryColumnHeaders />
                <th scope="col" className="w-28 px-4 py-3 text-right">
                  Thao tác
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--cns-divider)]">
              {isLoading ? <LoadingRows /> : null}
              {!isLoading ? (
                <DeviceGroup
                  module={simulatorModule}
                  moduleId={moduleId}

                  scenarios={moduleScenarios}
                  busy={busyModuleId !== null}
                  importInputRef={(node) => {
                    importInputRefs.current[moduleId] = node;
                  }}
                  onImport={(event) => void importScenario(moduleId, event)}
                  expandedScenarioIds={expandedScenarioIds}
                  onToggle={toggleScenario}
                  onGuidedEdit={setEditing}
                  onDownload={downloadScenario}
                  onDelete={deleteScenario}
                  quickEditDraft={quickEditDraft}
                  onStartEdit={startQuickEdit}
                  onCancelEdit={cancelQuickEdit}
                  onSaveEdit={() => void saveQuickEdit()}
                  onEditChange={(changes) =>
                    setQuickEditDraft((current) =>
                      current ? { ...current, ...changes } : current,
                    )
                  }
                />
              ) : null}
            </tbody>
          </table>
        </div>
        <ScenarioLibraryStatus />
      </div>
      </ScenarioLibraryControls>}

      {!loadError && !isLoading && <p className="mt-3 text-[13px] leading-relaxed text-[var(--cns-text-secondary)]">
        Có {moduleScenarios.length} kịch bản {simulatorModule.shortName} đã lưu. Import cùng mã sẽ cập nhật kịch bản hiện có.
      </p>}
    </main>
    </div>
  );
}

function LoadingRows() {
  return (
    <>
      {[0, 1, 2].map((i) => (
        <tr
          key={`skeleton-${i}`}
          aria-hidden="true"
          className="border-b border-[var(--cns-divider)] bg-[#e5e7eb] animate-pulse"
        >
          <th scope="row" className="px-6 py-3.5 font-normal max-w-[380px] bg-[#e5e7eb]">
            <div className="flex items-start gap-2.5">
              <div className="mt-0.5 size-4 shrink-0 rounded bg-slate-300" />
              <div className="min-w-0 flex-1 space-y-2">
                <div className="h-4 w-3/4 rounded bg-slate-300" />
                <div className="h-3 w-1/2 rounded bg-slate-300" />
              </div>
            </div>
          </th>
          <td className="whitespace-nowrap px-4 py-3.5 align-middle bg-[#e5e7eb]">
            <div className="h-5 w-16 rounded bg-slate-300" />
          </td>
          <td className="whitespace-nowrap px-4 py-3.5 align-middle bg-[#e5e7eb]">
            <div className="h-4 w-20 rounded bg-slate-300" />
          </td>
          <td className="whitespace-nowrap px-4 py-3.5 align-middle bg-[#e5e7eb]">
            <div className="h-5 w-12 rounded bg-slate-300" />
          </td>
          {["practice", "exam"].map((kind) => (
            <td key={kind} className="px-2 py-3.5 bg-[#e5e7eb]"><div className="mx-auto size-4 rounded-full bg-slate-300" /></td>
          ))}
          <td className="whitespace-nowrap px-6 py-3.5 align-middle text-right bg-[#e5e7eb]">
            <div className="flex items-center justify-end gap-1.5">
              <div className="size-8 rounded bg-slate-300" />
              <div className="size-8 rounded bg-slate-300" />
            </div>
          </td>
        </tr>
      ))}
    </>
  );
}

function DeviceGroup({
  module,
  moduleId,
  scenarios,
  busy: sourceBusy,
  importInputRef,
  onImport,
  expandedScenarioIds,
  onToggle,
  onGuidedEdit,
  onDownload,
  onDelete,
  quickEditDraft,
  onStartEdit,
  onCancelEdit,
  onSaveEdit,
  onEditChange,
}: {
  module: SimulatorModuleDefinition;
  moduleId: ScenarioParametersModuleId;
  scenarios: StoredScenarioParameters[];
  busy: boolean;
  importInputRef: (node: HTMLInputElement | null) => void;
  onImport: (event: ChangeEvent<HTMLInputElement>) => void;
  expandedScenarioIds: string[];
  onToggle: (scenarioId: string) => void;
  onGuidedEdit: (scenario: StoredScenarioParameters) => void;
  onDownload: (scenario: StoredScenarioParameters) => void;
  onDelete: (scenario: StoredScenarioParameters) => Promise<void>;
  quickEditDraft: QuickEditDraft | null;
  onStartEdit: (
    moduleId: ScenarioParametersModuleId,
    scenario: StoredScenarioParameters,
  ) => void;
  onCancelEdit: () => void;
  onSaveEdit: () => void;
  onEditChange: (
    changes: Partial<Omit<QuickEditDraft, "moduleId" | "scenarioId">>,
  ) => void;
}) {
  const libraryBusy = useScenarioLibraryBusy();
  const busy = sourceBusy || libraryBusy;
  return (
    <>
      <tr className="border-b border-[var(--cns-divider)] bg-[var(--cns-surface-card)]">
        <th
          scope="rowgroup"
          colSpan={7}
          className="px-6 py-4 font-normal"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-[18px] font-semibold leading-none text-[var(--cns-text-primary)]">
                  {module.shortName}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--cns-border-subtle)] bg-black/[0.05] px-2.5 py-1 text-[12px] font-medium leading-none text-[var(--cns-text-secondary)]">
                  <span className="size-1.5 rounded-full bg-[#22c55e]" />
                  <span>{moduleStatus(module)}</span>
                  <span aria-hidden>·</span>
                  <span>{scenarios.length} tình huống</span>
                </span>
              </div>

            </div>
            <div>
              <input
                ref={importInputRef}
                hidden
                type="file"
                accept="application/json,.json"
                onChange={onImport}
              />
            </div>
          </div>
        </th>
      </tr>
      {scenarios.length === 0 ? (
        <tr>
          <td
            colSpan={7}
            className="px-6 py-6 text-center text-[13px] text-[var(--cns-text-secondary)] bg-white"
          >
            Chưa có kịch bản
          </td>
        </tr>
      ) : (
        scenarios.map((scenario, index) => (
          <ScenarioRow
            key={scenario.id}
            module={module}
            moduleId={moduleId}
            scenario={scenario}
            rowIndex={index}
            expanded={expandedScenarioIds.includes(scenario.id)}
            onToggle={onToggle}
            onGuidedEdit={onGuidedEdit}
            onDownload={onDownload}
            onDelete={onDelete}
            busy={busy}
            quickEditDraft={
              quickEditDraft?.scenarioId === scenario.id ? quickEditDraft : null
            }
            onStartEdit={onStartEdit}
            onCancelEdit={onCancelEdit}
            onSaveEdit={onSaveEdit}
            onEditChange={onEditChange}
          />
        ))
      )}
    </>
  );
}

function ScenarioRow({
  module,
  moduleId,
  scenario,
  rowIndex = 0,
  expanded,
  onToggle,
  onGuidedEdit,
  onDownload,
  onDelete,
  busy,
  quickEditDraft,
  onStartEdit,
  onCancelEdit,
  onSaveEdit,
  onEditChange,
}: {
  module: SimulatorModuleDefinition;
  moduleId: ScenarioParametersModuleId;
  scenario: StoredScenarioParameters;
  rowIndex?: number;
  expanded: boolean;
  onToggle: (scenarioId: string) => void;
  onGuidedEdit: (scenario: StoredScenarioParameters) => void;
  onDownload: (scenario: StoredScenarioParameters) => void;
  onDelete: (scenario: StoredScenarioParameters) => Promise<void>;
  busy: boolean;
  quickEditDraft: QuickEditDraft | null;
  onStartEdit: (
    moduleId: ScenarioParametersModuleId,
    scenario: StoredScenarioParameters,
  ) => void;
  onCancelEdit: () => void;
  onSaveEdit: () => void;
  onEditChange: (
    changes: Partial<Omit<QuickEditDraft, "moduleId" | "scenarioId">>,
  ) => void;
}) {
  const simulatorHref = `${module.routes.simulator}?scenarioId=${encodeURIComponent(scenario.id)}`;
  return (
    <>
      <tr
        className={`${styles.row} border-b border-[var(--cns-divider)] transition-colors duration-150`}
        data-alt={rowIndex % 2 === 1}
      >
        <th scope="row" className="px-6 py-3.5 font-normal max-w-[380px]">
          <button
            type="button"
            className="group flex items-start gap-2.5 rounded-[6px] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0284c7] max-w-full"
            aria-expanded={expanded}
            aria-controls={`scenario-detail-${scenario.id}`}
            onClick={() => onToggle(scenario.id)}
            title={scenario.name}
          >
            <span className="mt-0.5 shrink-0 text-slate-600 transition-colors group-hover:text-[var(--cns-text-secondary)]">
              {expanded ? <CaretDown size={16} /> : <CaretRight size={16} />}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-[14px] font-medium leading-snug text-slate-900 transition-colors group-hover:text-[var(--cns-text-secondary)]">
                {scenario.name}
              </span>
              <span className="mt-0.5 block truncate font-mono text-[12px] text-slate-600">
                {scenario.scenarioId}
              </span>
            </span>
          </button>
        </th>
        <td className="whitespace-nowrap px-4 py-3.5 align-middle">
          <DifficultyBadge difficulty={scenario.difficulty} />
          <span className="mt-1 block text-[11px] text-slate-600">
            schema v{scenario.schemaVersion}
          </span>
        </td>
        <td className="whitespace-nowrap px-4 py-3.5 align-middle text-[12px] tabular-nums text-slate-600">
          {formatDate(scenario.updatedAt)}
        </td>
        <td className="whitespace-nowrap px-4 py-3.5 align-middle">
          <StatusSavedBadge />
        </td>
        <ScenarioLibraryCells scenario={scenario} disabled={busy} />
        <td className="whitespace-nowrap px-4 py-3.5 align-middle text-right">
          <div className="flex items-center justify-end gap-1.5">
            <ButtonLink
              href={simulatorHref}
              variant="primary"
              size="sm"
              aria-label="Mở simulator"
              title="Mở simulator"
              className="size-8 !px-0"
            >
              <ArrowSquareOut aria-hidden size={16} />
            </ButtonLink>
            <Button
              variant="danger"
              size="sm"
              aria-label="Xóa"
              title="Xóa"
              className="size-8 !px-0"
              disabled={busy}
              onClick={() => void onDelete(scenario)}
            >
              <Trash aria-hidden size={15} />
            </Button>
          </div>
        </td>
      </tr>
      {expanded ? (
        <ScenarioDetailRow
          module={module}
          scenario={scenario}
          busy={busy}
          quickEditDraft={quickEditDraft}
          onStartEdit={() => onStartEdit(moduleId, scenario)}
          onGuidedEdit={onGuidedEdit}
          onDownload={() => onDownload(scenario)}
          onCancelEdit={onCancelEdit}
          onSaveEdit={onSaveEdit}
          onEditChange={onEditChange}
        />
      ) : null}
    </>
  );
}

function ScenarioDetailRow({
  module,
  scenario,
  busy,
  quickEditDraft,
  onStartEdit,
  onGuidedEdit,
  onDownload,
  onCancelEdit,
  onSaveEdit,
  onEditChange,
}: {
  module: SimulatorModuleDefinition;
  scenario: StoredScenarioParameters;
  busy: boolean;
  quickEditDraft: QuickEditDraft | null;
  onStartEdit: () => void;
  onGuidedEdit: (scenario: StoredScenarioParameters) => void;
  onDownload: () => void;
  onCancelEdit: () => void;
  onSaveEdit: () => void;
  onEditChange: (
    changes: Partial<Omit<QuickEditDraft, "moduleId" | "scenarioId">>,
  ) => void;
}) {
  if (quickEditDraft) {
    return (
      <tr id={`scenario-detail-${scenario.id}`}>
        <td
          colSpan={7}
          className="border-l-[3px] border-[#0369a1] bg-[var(--cns-surface-card-subtle)] px-6 py-5 sm:px-10"
        >
          <div className="max-w-3xl">
            <h3 className="text-[14px] font-semibold text-[var(--cns-text-primary)]">
              Sửa nhanh kịch bản
            </h3>
            <form
              className="mt-3.5 grid gap-3 sm:grid-cols-2"
              onSubmit={(event) => {
                event.preventDefault();
                onSaveEdit();
              }}
            >
              <label className="grid gap-1.5 text-[12px] font-medium text-[var(--cns-text-secondary)]">
                Tên kịch bản
                <input
                  autoFocus
                  required
                  minLength={3}
                  value={quickEditDraft.name}
                  onChange={(event) =>
                    onEditChange({ name: event.currentTarget.value })
                  }
                  className="h-9 rounded-[8px] border border-[var(--cns-btn-ghost-border)] bg-[var(--cns-surface-card)] px-3 text-[13px] text-[var(--cns-text-primary)] outline-none focus:border-[#0284c7] focus:ring-2 focus:ring-[#0284c7]/20"
                />
              </label>
              <label className="grid gap-1.5 text-[12px] font-medium text-[var(--cns-text-secondary)]">
                Độ khó
                <select
                  value={quickEditDraft.difficulty}
                  onChange={(event) =>
                    onEditChange({
                      difficulty: event.currentTarget
                        .value as ScenarioDifficulty,
                    })
                  }
                  className="h-9 rounded-[8px] border border-[var(--cns-btn-ghost-border)] bg-[var(--cns-surface-card)] px-3 text-[13px] text-[var(--cns-text-primary)] outline-none focus:border-[#0284c7] focus:ring-2 focus:ring-[#0284c7]/20 cursor-pointer"
                >
                  <option value="basic">Cơ bản</option>
                  <option value="intermediate">Trung bình</option>
                  <option value="advanced">Nâng cao</option>
                </select>
              </label>
              <label className="grid gap-1.5 text-[12px] font-medium text-[var(--cns-text-secondary)] sm:col-span-2">
                Mô tả
                <textarea
                  value={quickEditDraft.description}
                  onChange={(event) =>
                    onEditChange({ description: event.currentTarget.value })
                  }
                  rows={3}
                  className="rounded-[8px] border border-[var(--cns-btn-ghost-border)] bg-[var(--cns-surface-card)] p-3 text-[13px] leading-relaxed text-[var(--cns-text-primary)] outline-none focus:border-[#0284c7] focus:ring-2 focus:ring-[#0284c7]/20"
                />
              </label>
              <p className="mt-1 text-[12px] text-[var(--cns-text-muted)] sm:col-span-2">
                Mã scenario và toàn bộ tham số kỹ thuật được giữ nguyên.
              </p>
              <div className="mt-2 flex flex-wrap gap-2 sm:col-span-2">
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={busy}
                >
                  {busy ? "Đang lưu…" : "Lưu thay đổi"}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={onCancelEdit}
                  disabled={busy}
                >
                  Hủy
                </Button>
              </div>
            </form>
          </div>
        </td>
      </tr>
    );
  }
  return (
    <tr id={`scenario-detail-${scenario.id}`}>
      <td
        colSpan={7}
        className="border-l-[3px] border-[#0369a1] bg-[var(--cns-surface-card-subtle)] px-6 py-5 sm:px-10"
      >
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,0.7fr)]">
          <div>
            <h3 className="text-[14px] font-semibold text-[var(--cns-text-primary)]">
              Chi tiết kịch bản
            </h3>
            <p className="mt-1.5 max-w-3xl whitespace-pre-wrap text-[13px] leading-relaxed text-[var(--cns-text-secondary)]">
              {scenario.description || "Không có mô tả."}
            </p>
            <dl className="mt-4 grid gap-x-6 gap-y-2.5 text-[12px] sm:grid-cols-2">
              <div>
                <dt className="text-[var(--cns-text-muted)]">Thiết bị</dt>
                <dd className="font-medium text-[var(--cns-text-primary)] mt-0.5">
                  {module.shortName}
                </dd>
              </div>
              <div>
                <dt className="text-[var(--cns-text-muted)]">Mã scenario</dt>
                <dd className="font-mono text-[var(--cns-text-primary)] mt-0.5">
                  {scenario.scenarioId}
                </dd>
              </div>
              <div>
                <dt className="text-[var(--cns-text-muted)]">Schema</dt>
                <dd className="text-[var(--cns-text-primary)] mt-0.5">
                  v{scenario.schemaVersion}
                </dd>
              </div>
              <div>
                <dt className="text-[var(--cns-text-muted)]">Cập nhật</dt>
                <dd className="tabular-nums text-[var(--cns-text-primary)] mt-0.5">
                  {formatDate(scenario.updatedAt)}
                </dd>
              </div>
            </dl>
          </div>
          <div>
            <details><summary className="cursor-pointer text-sm">Nội dung JSON</summary>
            <pre className="cns-scrollbar mt-2 max-h-64 overflow-auto rounded-[8px] border border-[var(--cns-border-subtle)] bg-[var(--cns-surface-card-subtle)] p-3 font-mono text-[11px] leading-relaxed text-[var(--cns-text-secondary)]">
              {JSON.stringify(scenario.definition, null, 2)}
            </pre></details>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button variant="primary" size="sm" disabled={busy} onClick={() => onGuidedEdit(scenario)}>Sửa từng bước</Button>
              <Button size="sm" disabled={busy} onClick={onStartEdit}><PencilSimple aria-hidden size={15} />Sửa nhanh</Button>
              <Button size="sm" disabled={busy} onClick={onDownload}><DownloadSimple aria-hidden size={15} />Tải JSON</Button>
            </div>
          </div>
        </div>
      </td>
    </tr>
  );
}
