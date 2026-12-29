import { useReducer, useState } from "react";
import { snapshot, transition, type Command, type State } from "./engine";
import { Remote } from "./Remote";
import {
  gradeScenario,
  startScenario,
  step,
  type VhfScenarioDefinition,
} from "./scenario";
import { useRadioClock } from "./useRadioClock";
import css from "./station.module.css";
const common = {
  moduleId: "vhf",
  schemaVersion: 1,
  difficulty: "basic",
  faults: {},
  reference: "§9.3 · PDF 145–147",
} as const;
const test = [step("press", "rrc"), step("release", "rrc")];
const drills: Record<"rrc" | "vcs", VhfScenarioDefinition> = {
  rrc: {
    ...common,
    id: "vhf-local-rrc",
    name: "RRC",
    title: "Gọi kênh",
    titleEn: "Recall a channel",
    description:
      "Gọi CH 02 cho cả thu và phát. Chọn Tx, giữ PTT đến khi OUT và tiếng hồi cùng sáng rồi nhả.",
    descriptionEn:
      "Recall CH 02 for both radios. Select Tx, hold PTT until OUT and Sidetone light, then release.",
    values: { rfDelay: 150 },
    connections: {},
    allowed: ["recall"],
    steps: [step("recall", "tx", 2), ...test],
  },
  vcs: {
    ...common,
    id: "vhf-local-vcs",
    name: "VCS",
    title: "Mất LAN1",
    titleEn: "LAN1 loss",
    description:
      "LAN1 mất kết nối. Bật khóa nhiễu rồi thử phát qua LAN2. Kiểm tra OUT và nhả PTT.",
    descriptionEn:
      "LAN1 is down. Enable squelch, test transmission over LAN2, verify OUT and release PTT.",
    values: { dualLan: true, squelch: false },
    connections: { lan1: false },
    allowed: ["squelch"],
    steps: [step("set", "squelch"), ...test],
  },
};
type Props = { mode: "rrc" | "vcs"; lang: "vi" | "en"; exit: () => void };
type Run = { state: State; verified: boolean };
function apply({ state, verified }: Run, c: Command): Run {
  const next = transition(state, c);
  if (c.type === "tick") return { state: next, verified };
  const before = snapshot(state);
  const ready =
    state.scenarioId === drills.rrc.id
      ? state.values.rxFrequency === state.channels.rx[1] &&
        state.values.txFrequency === state.channels.tx[1]
      : !before.lan1 && before.lan2 && state.values.squelch;
  return {
    state: next,
    verified:
      !!ready &&
      c.source === "rrc" &&
      c.type === "release" &&
      !!next.events.at(-1)?.accepted &&
      before.keyed &&
      before.sidetone &&
      before.audioInput === "VoIP" &&
      !snapshot(next).keyed,
  };
}
export function OperatorPractice(props: Props) {
  const [run, reset] = useState(0);
  return <Trial key={run} {...props} reset={() => reset((n) => n + 1)} />;
}
function Trial({ mode, lang, exit, reset }: Props & { reset: () => void }) {
  const task = drills[mode];
  const [{ state, verified }, dispatch] = useReducer(apply, task, (t) => ({
    state: startScenario(t, "local-" + mode),
    verified: false,
  }));
  const [result, check] = useState<boolean | null>(null);
  useRadioClock(dispatch, false, 50);
  const vi = lang === "vi";
  const view = snapshot(state);
  function send(cmd: Command) {
    if (cmd.source !== "rrc") return;
    check(null);
    dispatch(cmd);
  }
  return (
    <div className={css.stage}>
      <div className={css.task}>
        <p>{vi ? task.description : task.descriptionEn}</p>
        <div className={css.actions}>
          <button
            type="button"
            disabled={state.held.rrc !== undefined}
            onClick={() => check(verified && gradeScenario(task, state).solved)}
          >
            {vi ? "Kiểm tra" : "Check attempt"}
          </button>
          {result !== null && (
            <span role={result ? "status" : "alert"}>
              {result
                ? vi
                  ? "Đã hoàn thành."
                  : "Complete."
                : vi
                  ? "Chưa đạt yêu cầu."
                  : "Not complete."}
            </span>
          )}
          <button type="button" onClick={reset}>
            {vi ? "Làm lại" : "Restart"}
          </button>
          <button type="button" onClick={exit}>
            {vi ? "Về tủ máy" : "Return to rack"}
          </button>
        </div>
      </div>
      <Remote mode={mode} lang={lang} state={state} view={view} send={send} />
    </div>
  );
}
