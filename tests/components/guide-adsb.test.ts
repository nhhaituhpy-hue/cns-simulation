import { expect, it } from "vitest";
import { getAdsbGuideStep } from "@/lib/scenarios/guide-adsb";
import { TerminalEngine } from "@/lib/terminal-engine";
import { createRecordingStore } from "@/stores/recording-store";
import { createTerminalStore } from "@/stores/terminal-store";
import { DEFAULT_SCENARIOS } from "@/stores/scenario-store";
import type { LoginUser, Scenario } from "@/lib/types";

function practice(targetLoginUser: LoginUser, inputs: string[]) {
  const engine = new TerminalEngine({ targetLoginUser });
  const scenario: Scenario = {
    ...DEFAULT_SCENARIOS[0], targetLoginUser, hardwareFault: undefined,
    expectedActions: inputs.map((input, index) => {
      const result = engine.processInput(input);
      expect(result.accepted).toBe(true);
      return { ...result.recordableAction!, step: index + 1, timestamp: index };
    }),
  };
  const journal = createRecordingStore().getState;
  const terminal = createTerminalStore({
    acceptedLoginUsers: ["maintenance", "sysadmin"],
    onAuthenticated: () => journal().markAuthenticatedCorrectly(),
    recordAction: action => journal().addAction(action),
  }).getState;
  journal().beginAttempt(scenario.id);
  journal().markQcmsMonitoringOpened();
  journal().startTerminal();
  terminal().initialize(targetLoginUser);
  const guide = () => getAdsbGuideStep(scenario, journal(), terminal(), {
    view: "terminal", panel: "sites", groundStationsOpen: true, dialog: null,
  });
  const send = (...values: string[]) => values.forEach(value => terminal().processInput(value));
  return { guide, send, journal, terminal, scenario };
}

it("matches repeated native occurrences in order and guides journal correction, not raw log count", () => {
  const { guide, send, journal, scenario } = practice("maintenance", ["8", "2", "0", "2", "0"]);
  send(scenario.targetLoginUser, "training-only");
  expect(guide()?.text).toContain("Display System Statistics");
  send("1", "1");
  expect(guide()?.text).toContain("Enter");
  send("");
  expect(guide()?.text).toContain("menu trước");
  send("0", "8", "2", "99");
  expect(guide()?.text).toContain("Enter");
  send("");
  expect(guide()?.text).toContain("Display System Status Information");
  send("2", "0");
  expect(guide()?.text).toContain("dòng 5");
  journal().selectAll();
  expect(guide()?.text).toContain("Bỏ chọn");
  for (const n of [1, 2, 3, 4, 7]) journal().toggleSelectAction(n);
  expect(guide()?.solved).toBe(true);
  journal().toggleSelectAction(6);
  expect(guide()?.solved).not.toBe(true);
});

it("recovers wrong roles, paused recording and a completed wrong workflow value without leaking inputs", () => {
  const { guide, send, journal, scenario } = practice("sysadmin", ["9", "1", "0"]);
  send("maintenance", "training-only");
  expect(guide()?.text).toContain("X");
  send("X", scenario.targetLoginUser, "training-only");
  journal().toggleRecording();
  expect(guide()?.text).toContain("Tiếp tục ghi");
  journal().toggleRecording();
  send("9");
  expect(guide()?.text).toContain("Nhập 1");
  send("2");
  expect(guide()?.text).toContain("Enter");
  send("0");
  expect(guide()?.text).toContain("Change Actual Operation Mode");
  send("9", "1", "0");
  expect(guide()?.text).not.toMatch(/training-only|sysadmin|maintenance/);
  [2, 6, 7].forEach(n => journal().toggleSelectAction(n));
  expect(guide()?.solved).toBe(true);
});

it("reopens a reverted operating mode even when the selected history still matches", () => {
  const { guide, send, journal, scenario } = practice("sysadmin", ["9", "1", "0"]);
  send(scenario.targetLoginUser, "training-only", "9", "1", "0");
  journal().selectAll();
  expect(guide()?.solved).toBe(true);
  send("9", "1", "0");
  expect(guide()?.text).toContain("Change Actual Operation Mode");
  send("9");
  expect(guide()?.text).toContain("Nhập 1");
  send("1", "0");
  expect(guide()?.solved).toBe(true);
});
