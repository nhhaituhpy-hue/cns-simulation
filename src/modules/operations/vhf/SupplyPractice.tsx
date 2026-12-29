"use client";
import { useReducer, useState } from "react";
import { Rack } from "./Rack";
import { SupplyRear } from "./SupplyRear";
import { snapshot, transition, type Command, type State } from "./engine";
import {
  startScenario,
  gradeScenario,
  samples,
  step,
  type VhfScenarioDefinition,
} from "./scenario";
import { useRadioClock } from "./useRadioClock";
import css from "./station.module.css";
const transfer: VhfScenarioDefinition = {
  moduleId: "vhf",
  schemaVersion: 1,
  id: "vhf-local-psu-transfer",
  name: "PSU AC/DC",
  title: "Chuyển nguồn",
  titleEn: "Power transfer",
  difficulty: "basic",
  reference: "§3.5 · PDF 47–48",
  description:
    "Chuyển máy phát từ AC sang DC dự phòng mà không làm gián đoạn nguồn ra.",
  descriptionEn:
    "Transfer the transmitter from AC to backup DC without interrupting the output.",
  connections: { dc: false },
  values: { psuModel: "PSU-7006" },
  faults: {},
  allowed: ["ac", "dc"],
  steps: [
    step("connect", "dc"),
    step("connect", "ac", false),
    step("state", "tx"),
  ],
};
const restore = samples.find((s) => s.id === "vhf-tst-supply")!;
type Props = { lang: "vi" | "en"; exit: () => void };
type Attempt = { state: State; interrupted: boolean };
function apply(previous: Attempt, c: Command): Attempt {
  const state = transition(previous.state, c);
  // Latch an actual loss, even if the operator subsequently repeats the correct sequence.
  return { state, interrupted: previous.interrupted || !snapshot(state).psu };
}
export function SupplyPractice(props: Props) {
  const [attempt, restart] = useState(0);
  const [trial, choose] = useState(transfer);
  return (
    <Trial
      {...props}
      key={attempt}
      trial={trial}
      reset={() => restart((n) => n + 1)}
      next={() => {
        choose(trial === transfer ? restore : transfer);
        restart((n) => n + 1);
      }}
    />
  );
}
function Trial({
  lang,
  exit,
  trial,
  reset,
  next,
}: Props & {
  trial: VhfScenarioDefinition;
  reset: () => void;
  next: () => void;
}) {
  const [{ state, interrupted }, dispatch] = useReducer(apply, trial, (d) => ({
    state: startScenario(d, "psu-local"),
    interrupted: false,
  }));
  const [result, check] = useState<boolean | null>(null);
  useRadioClock(dispatch);
  const view = snapshot(state);
  function send(command: Command) {
    if (
      command.type !== "connect" ||
      command.source !== "rear" ||
      !command.key ||
      !trial.allowed.includes(command.key)
    )
      return;
    check(null);
    dispatch(command);
  }
  const t = (vi: string, en: string) => (lang === "vi" ? vi : en);
  const panel = { state, view, lang, send };
  return (
    <div className={`${css.drill} ${css.supply}`}>
      <div className={css.pair}>
        <Rack standalone="psu" {...panel} />
        <SupplyRear {...panel} />
      </div>
      <div className={css.brief}>
        <p>{t(trial.description, trial.descriptionEn)}</p>
        <div className={css.actions}>
          <button
            type="button"
            disabled={view.txBoot}
            onClick={() =>
              check(
                (trial !== transfer || !interrupted) &&
                  gradeScenario(trial, state).solved,
              )
            }
          >
            {t("Kiểm tra", "Check attempt")}
          </button>
          {result === true && (
            <button type="button" onClick={next}>
              {t("Bài tiếp theo", "Next exercise")}
            </button>
          )}
          {result === false && (
            <button type="button" onClick={reset}>
              {t("Làm lại", "Restart")}
            </button>
          )}
          <button type="button" onClick={exit}>
            {t("Về tủ máy", "Return to rack")}
          </button>
        </div>
        {result !== null && (
          <p role={result ? "status" : "alert"}>
            {result
              ? t("Đã hoàn thành.", "Complete.")
              : t("Chưa đạt yêu cầu.", "Not complete.")}
          </p>
        )}
      </div>
    </div>
  );
}
