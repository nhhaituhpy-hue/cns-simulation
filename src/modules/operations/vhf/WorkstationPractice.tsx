import { useReducer, useState } from "react";
import { snapshot, transition, type Command } from "./engine";
import { Remote } from "./Remote";
import {
  gradeScenario,
  samples,
  startScenario,
  step,
  type VhfScenarioDefinition,
} from "./scenario";
import { useRadioClock } from "./useRadioClock";
import css from "./station.module.css";
const drills: Record<"rcms" | "mdt", VhfScenarioDefinition> = {
  rcms: {
    moduleId: "vhf",
    schemaVersion: 1,
    id: "vhf-local-rcms",
    title: "Báo động TX",
    titleEn: "TX alarm",
    name: "RCMS",
    difficulty: "basic",
    reference: "§9.5, §12.1 · PDF 151, 221–223",
    description:
      "Xác nhận báo động SWR cao trên máy phát. Kiểm tra trạng thái sau khi xác nhận.",
    descriptionEn:
      "Acknowledge the High SWR alarm on the transmitter. Check its status afterwards.",
    values: {},
    faults: { highSwr: true },
    connections: {},
    allowed: [],
    steps: [step("ack", "highSwr")],
  },
  mdt: samples.find((x) => x.id === "vhf-tst-squelch")!,
};
type Props = { mode: "rcms" | "mdt"; lang: "vi" | "en"; exit: () => void };
export function WorkstationPractice(props: Props) {
  const [run, reset] = useState(0);
  return <Trial key={run} {...props} reset={() => reset((n) => n + 1)} />;
}
function Trial({ mode, lang, exit, reset }: Props & { reset: () => void }) {
  const task = drills[mode];
  const [state, dispatch] = useReducer(transition, task, (t) =>
    startScenario(t, "local-" + mode),
  );
  const [result, check] = useState<boolean | null>(null);
  useRadioClock(dispatch);
  const [reviewed, review] = useState(false);
  const vi = lang === "vi";
  const view = snapshot(state);
  function send(cmd: Command) {
    if (cmd.source !== mode) return;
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
            onClick={() =>
              check(
                (mode === "mdt" || reviewed) &&
                  gradeScenario(task, state).solved,
              )
            }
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
      <Remote
        onReviewAck={() => {
          if (view.alarms.some((a) => a.id === "highSwr" && a.ack)) {
            review(true);
            check(null);
          }
        }}
        mode={mode}
        lang={lang}
        state={state}
        view={view}
        send={send}
      />
    </div>
  );
}
