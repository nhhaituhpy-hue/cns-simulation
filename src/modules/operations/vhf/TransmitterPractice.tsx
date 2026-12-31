"use client";

import { useReducer, useState } from "react";
import { Rack } from "./Rack";
import { snapshot, transition, type Command } from "./engine";
import {
  gradeScenario,
  startScenario,
  step,
  type VhfScenarioDefinition,
} from "./scenario";
import { AudioMonitor } from "./AudioMonitor";
import { useRadioClock } from "./useRadioClock";
import css from "./station.module.css";

// Replay against the normal VHF rubric, without publishing an exercise or writing exam data.
const base = {
  moduleId: "vhf",
  schemaVersion: 1,
  connections: {},
  values: {},
  faults: {},
  allowed: ["txVolume", "txBrightness", "power", "mic"],
} as const;
const trials: VhfScenarioDefinition[] = [
  {
    ...base,
    id: "vhf-local-tx-recall",
    name: "TX CH02",
    title: "Thử phát tại chỗ",
    titleEn: "Local transmit test",
    difficulty: "basic",
    reference: "§3.1, §11.2.2 · PDF 28–30, 167",
    description:
      "Gọi CH 02 trên máy phát. Giữ PTT để kiểm tra phát và tiếng hồi, sau đó nhả phím.",
    descriptionEn:
      "Recall CH 02 on the transmitter. Hold PTT to check output and sidetone, then release it.",
    allowed: [...base.allowed, "recall"],
    steps: [
      step("recall", "tx", 2),
      step("press", "front"),
      step("release", "front"),
    ],
  },
  {
    ...base,
    id: "vhf-local-tx-bite",
    name: "TX AL",
    title: "Kiểm tra báo động",
    titleEn: "Inspect an alarm",
    difficulty: "intermediate",
    reference: "§3.1, §12.4 · PDF 30, 222–223",
    description:
      "Máy phát báo AL. Đọc chi tiết trong BITE và xác nhận trong bài tập TST. Không thử phát khi còn lỗi.",
    descriptionEn:
      "AL is lit. Read the BITE detail and acknowledge it in the TST exercise. Do not transmit into a fault.",
    allowed: [...base.allowed],
    allowedPanels: ["rack"],
    faults: { highSwr: true },
    steps: [
      step("inspect", "highSwr"),
      step("ack", "highSwr"),
      step("state", "noTx"),
    ],
  },
];

type Props = { lang: "vi" | "en"; exit: () => void };
export function TransmitterPractice(props: Props) {
  const [attempt, restart] = useState(0);
  const [index, choose] = useState(0);
  return (
    <Trial
      {...props}
      key={attempt}
      trial={trials[index]}
      retry={() => restart((n) => n + 1)}
      next={() => {
        choose((i) => (i + 1) % trials.length);
        restart((n) => n + 1);
      }}
    />
  );
}
function Trial({
  lang,
  exit,
  trial,
  retry,
  next,
}: Props & {
  trial: VhfScenarioDefinition;
  retry: () => void;
  next: () => void;
}) {
  const [state, dispatch] = useReducer(transition, trial, (d) =>
    startScenario(d, "tx-local"),
  );
  const [result, check] = useState<boolean | null>(null);
  const t = (vi: string, en: string) => (lang === "vi" ? vi : en);
  const view = snapshot(state);
  useRadioClock(dispatch);
  function send(c: Command) {
    if (c.source !== "front" || c.unit !== "tx") return;
    check(null);
    dispatch(c);
  }
  return (
    <div className={`${css.drill} ${css.transmit}`}>
      <Rack standalone="tx" state={state} view={view} send={send} lang={lang} />
      <div className={css.brief}>
        <p>{t(trial.description, trial.descriptionEn)}</p>
        <AudioMonitor
          localOnly
          lang={lang}
          input={{
            audio: false,
            signal: false,
            sidetone: view.sidetone,
            mic: false,
            volumes: [0],
            routes: [false],
            side:
              (Number(state.values.sidetoneLevel) *
                Number(state.values.txVolume)) /
              100,
            tone: 850,
          }}
        />
        <div className={css.actions}>
          <button
            type="button"
            disabled={state.held.front !== undefined}
            onClick={() => check(gradeScenario(trial, state).solved)}
          >
            {t("Kiểm tra", "Check attempt")}
          </button>
          {result === true && (
            <button type="button" onClick={next}>
              {t("Bài tiếp theo", "Next exercise")}
            </button>
          )}
          {result === false && (
            <button type="button" onClick={retry}>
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
