"use client";

import { useReducer, useState, useEffect, useRef } from "react";
import {
  receiver,
  checkReception,
  signalAt,
  testLevels,
} from "./receiverExercise";
import { snapshot, transition, type Command } from "./engine";
import {useRadioClock} from "./useRadioClock";
import { Rack } from "./Rack";
import { AudioMonitor } from "./AudioMonitor";
import css from "./station.module.css";

// Local diagnostic exercise only. No exam token, submission, or official score.
export function ReceiverPractice({
  lang,
  exit,
}: {
  lang: "vi" | "en";
  exit: () => void;
}) {
  const [caseNumber, setCase] = useState(0);
  return (
    <Trial
      key={caseNumber}
      index={caseNumber}
      lang={lang}
      exit={exit}
      next={() => setCase((n) => n + 1)}
    />
  );
}

function Trial({
  index,
  lang,
  exit,
  next,
}: {
  index: number;
  lang: "vi" | "en";
  exit: () => void;
  next: () => void;
}) {
  const [state, dispatch] = useReducer(transition, index, receiver);
  const [checked, setChecked] = useState<boolean | null>(null);
  const [testing, test] = useState(false);
  const face = useRef<HTMLFieldSetElement>(null);
  const view = snapshot(state);
  useEffect(() => {
    if (!testing) return;
    const rect = face.current?.getBoundingClientRect();
    if (rect && (rect.top < 64 || rect.bottom > window.innerHeight))
      face.current?.scrollIntoView?.({ block: "center", behavior: "instant" });
    const pulses = testLevels.map((level, i) =>
      window.setTimeout(() => dispatch(signalAt(level)), i * 800),
    );
    const done = window.setTimeout(() => test(false), testLevels.length * 800);
    return () => {
      pulses.forEach((id) => window.clearTimeout(id));
      window.clearTimeout(done);
    };
  }, [testing]);
  const t = (vi: string, en: string) => (lang === "vi" ? vi : en);
  useRadioClock(dispatch);
  function send(c: Command) {
    if (testing || c.source !== "front" || c.unit !== "rx") return;
    setChecked(null);
    dispatch(c);
  }
  return (
    <div className={css.drill}>
      <fieldset ref={face} disabled={testing} className={css.receiver}>
        <Rack standalone="rx" state={state} view={view} send={send} lang={lang} />
      </fieldset>
      <div className={css.brief}>
        <p>
          {t(
            "Máy thu có tín hiệu nhưng loa không phát tiếng. Khôi phục thu tại máy, giữ chức năng squelch.",
            "There is a signal but the loudspeaker is silent. Restore reception at the receiver and keep squelch enabled.",
          )}
        </p>
        <AudioMonitor
          localOnly
          lang={lang}
          input={{
            audio: view.speaker,
            signal: view.signal,
            sidetone: false,
            mic: false,
            volumes: [Number(state.values.speakerVolume) * view.audioGain],
            routes: [view.speaker],
            side: 0,
            tone: 0,
          }}
        />
        <div className={css.actions}>
          <button
            type="button"
            disabled={testing}
            onClick={() => {
              setChecked(checkReception(state, index));
              test(true);
            }}
          >
            {testing
              ? t("Đang kiểm tra…", "Checking reception…")
              : t("Kiểm tra thu", "Check reception")}
          </button>
          {!testing && checked && (
            <button type="button" onClick={next}>
              {t("Bài tiếp theo", "Next exercise")}
            </button>
          )}
          <button type="button" onClick={exit}>
            {t("Về tủ máy", "Return to rack")}
          </button>
        </div>
        {!testing && checked !== null && (
          <p role={checked ? "status" : "alert"}>
            {checked
              ? t("Đã khôi phục thu.", "Reception restored.")
              : t("Chưa khôi phục thu.", "Reception not restored.")}
          </p>
        )}
      </div>
    </div>
  );
}
