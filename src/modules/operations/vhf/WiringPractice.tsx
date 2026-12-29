import { useReducer, useState } from "react";
import { Rear } from "./Rear";
import { transition, snapshot, type Command } from "./engine";
import {
  step,
  gradeScenario,
  startScenario,
  type VhfScenarioDefinition,
} from "./scenario";
import { useRadioClock } from "./useRadioClock";
import css from "./station.module.css";
const trials: VhfScenarioDefinition[] = (["rem", "link"] as const).map(
  (key) => ({
    id: "vhf-local-rear-" + key,
    moduleId: "vhf",
    schemaVersion: 1,
    name: key,
    title: "Đấu nối",
    titleEn: "Wiring",
    difficulty: "basic",
    description:
      key === "rem"
        ? "Máy phát vẫn có nguồn nhưng không đọc được trạng thái PSU. Khôi phục đường giám sát."
        : "Khôi phục liên kết cáp trực tiếp giữa máy thu và máy phát. Giữ nguyên đường giám sát nguồn.",
    descriptionEn:
      key === "rem"
        ? "The powered transmitter cannot read the PSU. Restore supervision."
        : "Restore the direct cable between the radios. Keep PSU supervision connected.",
    reference: "§3.2, §3.4, §3.6 · PDF 37–38, 46, 50, 193",
    values: {},
    faults: {},
    connections: { [key]: false },
    allowed: ["rem", "rem2", "link"],
    steps: [step("connect", key)],
  }),
);
type Props = { lang: "vi" | "en"; exit: () => void };
function setup(trial: VhfScenarioDefinition) {
  const state = startScenario(trial, "rear-local");
  // The first lesson begins with both ends off. The second is a single-ended fault.
  return trial === trials[0]
    ? transition(state, {
        type: "connect",
        key: "rem",
        source: "rear",
        end: "psu",
        value: false,
      })
    : state;
}
export function WiringPractice(props: Props) {
  const [attempt, set] = useState(0);
  return (
    <Trial
      key={attempt}
      {...props}
      trial={trials[attempt % 2]}
      next={(reset) => set((n) => n + (reset ? 2 : 1))}
    />
  );
}
function Trial({
  lang,
  exit,
  trial,
  next,
}: Props & { trial: VhfScenarioDefinition; next: (reset: boolean) => void }) {
  const [state, dispatch] = useReducer(transition, trial, setup);
  const [result, check] = useState<boolean | null>(null);
  useRadioClock(dispatch);
  const view = snapshot(state);
  const vi = lang === "vi";
  function send(c: Command) {
    if (
      c.type === "connect" &&
      c.source === "rear" &&
      c.key &&
      trial.allowed.includes(c.key)
    ) {
      check(null);
      dispatch(c);
    }
  }
  return (
    <div className={css.stage}>
      <div className={css.task}>
        <p>{vi ? trial.description : trial.descriptionEn}</p>
        <div className={css.actions}>
          <button
            type="button"
            onClick={() =>
              check(
                gradeScenario(trial, state).solved &&
                  view.psuBite &&
                  state.connections.link &&
                  state.connections.rem2,
              )
            }
          >
            {vi ? "Kiểm tra" : "Check attempt"}
          </button>
          {result !== null && (
            <>
              <span role={result ? "status" : "alert"}>
                {result
                  ? vi
                    ? "Đã hoàn thành."
                    : "Complete."
                  : vi
                    ? "Chưa đạt yêu cầu."
                    : "Not complete."}
              </span>
              <button type="button" onClick={() => next(!result)}>
                {result
                  ? vi
                    ? "Bài tiếp theo"
                    : "Next exercise"
                  : vi
                    ? "Làm lại"
                    : "Restart"}
              </button>
            </>
          )}
          <button type="button" onClick={exit}>
            {vi ? "Về tủ máy" : "Return to rack"}
          </button>
        </div>
      </div>
      <Rear state={state} lang={lang} view={view} send={send} practice />
    </div>
  );
}
