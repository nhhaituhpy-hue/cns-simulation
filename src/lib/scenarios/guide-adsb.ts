import type { PracticeGuideStep } from "@/components/scenario/practice-guide";
import type { QcmsPanel } from "@/components/qcms/qcms-toolbar";
import { getActionIdentity, gradeHardwareSelection, isGradableAction } from "@/lib/grading";
import { getMenuDefinition, type MenuTree } from "@/lib/menu-data";
import { normalizeMenuId, normalizeTerminalInput } from "@/lib/normalization";
import { TerminalEngine, type TerminalEnginePersistentState } from "@/lib/terminal-engine";
import type { LoginUser, RecordedAction, Scenario } from "@/lib/types";
import type { RecordingStoreState } from "@/stores/recording-store";
import type { TerminalStore } from "@/stores/terminal-store";

export type AdsbGuideDraft = { pathIndex: number; inspected?: string; marked: string[] };

type Screen = {
  hardware?: AdsbGuideDraft;
  view: "qcms" | "terminal";
  panel: QcmsPanel;
  groundStationsOpen: boolean;
  dialog: "maintenance" | "other" | null;
};

const step = (id: string, text: string): PracticeGuideStep => ({ id: `adsb:${id}`, text });
const openTerminal = step("terminal", "Chọn Terminal để mở phiên bảo trì.");

export function getAdsbGuideStep(scenario: Scenario, recording: RecordingStoreState, terminal: TerminalStore, screen: Screen): PracticeGuideStep | null {
  if (recording.scenarioId !== scenario.id || terminal.authPhase === "not-initialized") return null;
  const closeHardware = step("close-hardware", "Đóng chẩn đoán phần cứng để hoàn tất phần kiểm tra trước.");
  if (screen.hardware && !recording.qcmsMonitoringOpened) return closeHardware;
  if (screen.dialog === "other") return step("close", "Đóng cửa sổ hiện tại để quay lại QCMS.");
  if (screen.dialog === "maintenance") return step("maintenance", "Chọn “Mở ứng dụng bảo trì” trong cửa sổ giám sát.");
  if (!recording.qcmsMonitoringOpened) {
    if (screen.view !== "qcms") return step("qcms", "Chọn QCMS để kiểm tra cảm biến.");
    if (screen.panel !== "sites" || !screen.groundStationsOpen) return step("sites", "Chọn SITES trên thanh công cụ QCMS.");
    const site = scenario.sites.find(s => s.sensorA?.id === scenario.targetSensorId || s.sensorB?.id === scenario.targetSensorId);
    if (!site) return null;
    const label = site.sensorA?.id === scenario.targetSensorId ? "A" : "B";
    return step("monitor", `Mở giám sát Sensor ${label} tại ${site.name} trên QCMS.`);
  }
  const expected = scenario.expectedActions.filter(isGradableAction);
  const selected = recording.selectedActions.filter(isGradableAction);
  const journal = recording.allActions.filter(isGradableAction);
  if (!expected.length) return null;

  // A passing grade requires an exact ordered match. Consume each occurrence
  // once, keeping the original row numbers even after unrelated detours.
  const matched: RecordedAction[] = [];
  for (const action of journal) {
    if (matched.length === expected.length) break;
    if (!action.resultLabel.startsWith("Invalid ") && sameAction(action, expected[matched.length])) matched.push(action);
  }
  const next = expected[matched.length];
  if (next || !recording.authenticatedCorrectly) {
    if (screen.hardware) return closeHardware;
    if (screen.view !== "terminal") return openTerminal;
    return terminalStep(terminal, recording, expected, matched.length);
  }

  // A later, unselected edit can undo an earlier setting. Derive the target
  // from an isolated engine, never by applying inputs to the live store.
  const correction = revertedSetting(scenario, expected, terminal);
  if (correction !== null) {
    if (screen.hardware) return closeHardware;
    if (screen.view !== "terminal") return openTerminal;
    return terminalStep(terminal, recording, expected, correction);
  }

  // Check the submitted sequence independently: manual checks append to the
  // selection, so an out-of-order suffix must be cleared before adding rows.
  const extra = selected.find((action, i) => action.resultLabel.startsWith("Invalid ") || !expected[i] || !sameAction(action, expected[i]));
  if (extra || selected.length !== expected.length) {
    if (screen.hardware) return closeHardware;
    if (screen.view !== "terminal") return openTerminal;
    if (extra) return step(`remove:${extra.step}`, `Bỏ chọn dòng ${extra.step} trong Nhật ký thao tác.`);
    if (!selected.length && journal.length === matched.length) return step("select-all", "Nhấn “Chọn tất cả thao tác” trong Nhật ký thao tác.");
    const row = matched[selected.length];
    if (selected.some(a => a.step === row.step)) return step("clear", "Nhấn “Bỏ chọn thao tác” để chọn lại theo đúng thứ tự.");
    return step(`select:${row.step}`, `Chọn dòng ${row.step} trong Nhật ký thao tác.`);
  }
  const fault = scenario.hardwareFault;
  if (fault && screen.hardware) {
    const draft = screen.hardware;
    const diff = gradeHardwareSelection(fault.faultyComponentIds, draft.marked);
    if (diff.exactMatch) return step("save", "Nhấn “Lưu lựa chọn phần cứng”.");
    const extraId = diff.extraComponentIds[0];
    const id = extraId ?? diff.missedComponentIds[0];
    const component = fault.hardwareLayout.find(c => c.id === id);
    if (!component) return null;
    const label = `${component.name} (${component.eplId})`;
    if (draft.inspected === id) return step(`mark:${id}`, `${extraId ? "Bỏ chọn" : "Chọn"} “Đánh dấu phần cứng sự cố” cho ${label}.`);
    if (!fault.signalPaths[draft.pathIndex]?.componentIds.includes(id)) {
      const path = fault.signalPaths.find(path => path.componentIds.includes(id));
      return path ? step(`path:${path.id}`, `Chọn tuyến “${path.name}” trên sơ đồ.`) : null;
    }
    return step(`inspect:${id}`, `Chọn ${label} trên sơ đồ đường tín hiệu.`);
  }
  if (fault && !gradeHardwareSelection(fault.faultyComponentIds, recording.diagnosedComponentIds).exactMatch) {
    if (recording.phase === "hardware") return step("hardware", "Chọn “Bước 2 · Xác định phần cứng”.");
    if (screen.view !== "terminal") return openTerminal;
    return step("complete", "Nhấn “Hoàn tất Terminal và tiếp tục”.");
  }
  return { ...step("solved", "Đã đáp ứng các yêu cầu của bài ôn tập ADS-B."), solved: true };
}

function revertedSetting(scenario: Scenario, expected: RecordedAction[], terminal: TerminalStore) {
  if (!expected.some(a => a.kind === "value-input")) return null;
  const sensor = scenario.sites.flatMap(s => [s.sensorA, s.sensorB]).find(s => s?.id === scenario.targetSensorId);
  const live = terminal.getPersistentState();
  if (!sensor || !live) return null;
  let engine: TerminalEngine | undefined;
  const settings = new Map<string, number>();
  let mode: number | null = null;
  for (const [i, action] of expected.entries()) {
    if (!engine || engine.getState().exited) {
      const previous: TerminalEnginePersistentState | undefined = engine?.getPersistentState();
      engine = new TerminalEngine({
        targetLoginUser: normalizeMenuId(action.menuId).startsWith("sa.") ? "sysadmin" : "maintenance",
        sensorDataProfile: sensor.dataProfile, sensorMonitoring: sensor.monitoring,
      });
      if (previous) engine.restorePersistentState(previous);
    }
    const before = engine.getState();
    if (before.pendingSensitive || before.currentMenuId !== normalizeMenuId(action.menuId)) return null;
    const result = engine.processInput(action.input);
    if (!result.accepted) return null;
    const after = engine.getState();
    if (before.operationMode !== after.operationMode) mode = i;
    for (const key of Object.keys(after.settings)) {
      if (after.settings[key] !== before.settings[key]) settings.set(key, i);
    }
  }
  const end = engine?.getState();
  if (end && mode !== null && end.operationMode !== live.runtime.operationMode) return mode;
  for (const [key, index] of settings) {
    if (end?.settings[key] !== live.settings[key]) return index;
  }
  return null;
}

function sameAction(left: RecordedAction, right: RecordedAction) {
  return left.kind === right.kind && getActionIdentity(left) === getActionIdentity(right);
}

// Resolve from the actual menu, including the alternate maintenance menus.
function route(menus: MenuTree, from: string, to: string, maintenance: boolean, seen = new Set<string>()): number | null {
  if (seen.has(from)) return null;
  seen.add(from);
  for (const item of menus[from]?.items ?? []) {
    if (item.action.type !== "navigate") continue;
    const id = item.action.targetMenuId;
    const target = maintenance && menus[`${id}-maintenance`] ? `${id}-maintenance` : id;
    if (target === to || route(menus, target, to, maintenance, seen) !== null) return item.number;
  }
  return null;
}

function terminalStep(terminal: TerminalStore, recording: RecordingStoreState, expected: RecordedAction[], index: number): PracticeGuideStep | null {
  const next = expected[index] ?? expected[0];
  const target = normalizeMenuId(next.menuId);
  const role: LoginUser = target.startsWith("sa.") ? "sysadmin" : "maintenance";
  const { menus } = getMenuDefinition(role);
  if (!menus[target]) return null;
  if (terminal.authPhase === "username") {
    const label = role === "sysadmin" ? "quản trị hệ thống" : "bảo trì";
    return step(`login:${index}`, `Tại login:, nhập tên đăng nhập mô phỏng cho vai trò ${label}.`);
  }
  if (terminal.authPhase === "password") return step("password", "Tại Password:, nhập mật khẩu mô phỏng theo hướng dẫn trên Terminal.");
  const exit = step("exit", "Nhập X để thoát phiên Terminal hiện tại.");
  if (terminal.loginUser !== role || terminal.pendingSensitive) return exit;
  if (!recording.isRecording) return step("resume", "Nhấn “Tiếp tục ghi” trong Nhật ký thao tác.");
  const current = terminal.currentMenuId;
  const prompt = terminal.pendingPrompt;
  const input = normalizeTerminalInput(next.input);
  const enter = step(`return:${index}`, "Nhấn Enter để trở về menu trước.");
  if (prompt === "display") return enter;
  if (input === "X" && current === target) return exit;

  // A wrong value or reconnect may leave the expected prompt closed. Reopen
  // its native menu entry and replay only the values needed for that prompt.
  let start = index;
  while (start > 0 && expected[start]?.kind === "value-input") start--;
  if (prompt) {
    if (current !== target || next.kind !== "value-input" || start === index) return exit;
    const actions = recording.allActions.filter(action => !action.resultLabel.startsWith("Invalid "));
    const lastMenu = actions.findLastIndex(action => action.kind === "menu-selection");
    const sequence = actions.slice(lastMenu);
    if (lastMenu < 0 || sequence.length > index - start || !sequence.every((a, i) => sameAction(a, expected[start + i]))) return exit;
    const value = normalizeTerminalInput(expected[start + sequence.length].input);
    // Do not echo arbitrary text, output, sensitive prompts or authentication.
    if (!/^(?:-?\d+|(?:\d{1,3}\.){3}\d{1,3})$/.test(value)) return null;
    return step(`value:${start + sequence.length}`, `Nhập ${value} tại lời nhắc hiện tại của Terminal.`);
  }
  const menu = menus[current];
  if (!menu) return null;
  let choice = Number(normalizeTerminalInput(expected[start]?.input ?? next.input));
  if (current !== target) {
    const maintenance = terminal.getPersistentState()?.runtime.operationMode === "MAINTENANCE";
    const via = route(menus, current, target, maintenance);
    if (via === null) return terminal.menuStack.length ? enter : null;
    choice = via;
  }
  if (choice === 0) return enter;
  const item = menu.items.find(option => option.number === choice);
  if (!item || (item.action.type === "input" && item.action.sensitive)) return null;
  return step(`menu:${index}:${current}:${choice}`, `Trong ${menu.title}, nhập ${choice} (${item.label}).`);
}
