"use client";
import { useState } from "react";
import {
  manualPowerLocked,
  validValue,
  params,
  type Param,
  type Value,
  type Source,
} from "./engine";
import type { PanelProps } from "./panel";
import s from "./station.module.css";
type Props = PanelProps & {
  keys: string[];
  source: Source;
  readOnly?: boolean;
};
function Field({ p, props }: { p: Param; props: Props }) {
  const { state, send, source, readOnly, lang, disabled } = props;
  const en = lang === "en";
  const value = state.values[p.key] ?? p.default;
  const [draft, set] = useState(String(value));
  const dirty = draft !== String(value);
  const label = (en ? p.label : p.vi) + (p.suffix ? ` (${p.suffix})` : "");
  const choices =
    p.options ?? (typeof value === "boolean" ? [true, false] : undefined);
  const next: Value =
    typeof value === "boolean"
      ? draft === "true"
      : typeof value === "number"
        ? Number(draft)
        : draft;
  const invalid = dirty && (!draft.trim() || !validValue(p.key, next));
  const locked =
    manualPowerLocked(state, source, p.key) ||
    (state.allowed !== undefined && !state.allowed.includes(p.key)) ||
    disabled ||
    readOnly ||
    (p.trainer && source !== "trainer");
  return (
    <div className={s.field} data-dirty={dirty}>
      <label>
        <span>{label}</span>
        {choices ? (
          <select
            value={draft}
            disabled={locked}
            onChange={(e) => set(e.target.value)}
          >
            {choices.map((x) => (
              <option key={String(x)} value={String(x)}>
                {typeof x === "boolean" ? (x ? "ON" : "OFF") : String(x)}
              </option>
            ))}
          </select>
        ) : (
          <input
            type={typeof value === "number" ? "number" : "text"}
            min={p.min}
            max={p.max}
            step={p.step}
            disabled={locked}
            value={draft}
            aria-invalid={invalid}
            onChange={(e) => set(e.target.value)}
          />
        )}
      </label>
      {invalid && (
        <span role="alert">
          {p.key === "ip"
            ? "192.0.2.1 – 192.0.2.254"
            : `${p.min} – ${p.max} · ${en ? "Step" : "Bước"} ${p.step}`}
        </span>
      )}
      {dirty && (
        <div>
          <button
            type="button"
            disabled={locked || invalid}
            onClick={() =>
              send({ type: "set", source, key: p.key, value: next })
            }
          >
            {en ? "Apply" : "Áp dụng"}
          </button>
          <button type="button" onClick={() => set(String(value))}>
            {en ? "Cancel" : "Hủy"}
          </button>
        </div>
      )}
    </div>
  );
}
export function Fields(props: Props) {
  return (
    <div className={s.fields}>
      {props.keys.map((key) => {
        const p = params.find((a) => a.key === key);
        return p ? (
          <Field
            key={`${key}:${props.state.values[key]}`}
            p={p}
            props={props}
          />
        ) : null;
      })}
    </div>
  );
}
