"use client";

import { useEffect, useId, useRef, useState } from "react";
import { connectors, faultIds, params, validValue, type Param, type Value } from "./engine";
import {
  simulationCodes,
  deviceName,
  alarmKeys,
  finalSignals,
  parseVhfScenarioDefinition,
  permissions,
  requiredPermission,
  samples,
  signalLabels,
  step,
  stepKinds,
  stepLabel,
  stepWorkstations,
  writable,
  type VhfScenarioDefinition as Definition,
  type VhfStep,
} from "./scenario";
import { workstationName, workstations, workstationSummary } from "./workstations";
import styles from "./Training.module.css";

export type Lang = "vi" | "en";
export const titleOf = (d: Definition, lang: Lang) => (lang === "vi" ? d.title : d.titleEn);
export const taskOf = (d: Definition, lang: Lang) => (lang === "vi" ? d.description : d.descriptionEn);
export const difficultyNames = {
  vi: { basic: "Cơ bản", intermediate: "Trung bình", advanced: "Nâng cao" },
  en: { basic: "Basic", intermediate: "Intermediate", advanced: "Advanced" },
};
const actions: Record<VhfStep["kind"], [string, string]> = {
  outage: ["Mất nguồn dự phòng", "Backup supply loss"],
  set: ["Đặt tham số", "Set parameter"],
  power: ["Nguồn", "Power"],
  recall: ["Gọi kênh", "Recall"],
  store: ["Lưu kênh", "Store"],
  connect: ["Đấu nối", "Connection"],
  inspect: ["Đọc BITE", "Read BITE"],
  ack: ["Xác nhận cảnh báo", "Acknowledge"],
  press: ["Nhấn PTT", "Press PTT"],
  release: ["Nhả PTT", "Release PTT"],
  timeout: ["Giữ đến khi ngắt", "Hold until timeout"],
  state: ["Trạng thái cuối", "Final state"],
};
const setupLabels: Record<string, string> = {
  txOn: "Nguồn TX ban đầu",
  rxOn: "Nguồn RX ban đầu",
  backupEnabled: "Máy dự phòng",
  txLevel: "Quyền TX",
  rxLevel: "Quyền RX",
  rssi: "Mức thu",
  sn: "Tỷ số tín hiệu trên nhiễu",
  swr: "Hệ số sóng đứng",
  rssiThreshold: "Ngưỡng RSSI",
  snThreshold: "Ngưỡng S/N",
  squelch: "Khóa nhiễu",
  sqMode: "Chế độ khóa nhiễu",
  txLow: "Ép công suất thấp",
  txMain: "Máy phát chính",
  rxMain: "Máy thu chính",
  txTimeout: "Giới hạn thời gian phát",
  txService: "Bảo dưỡng TX",
  rxService: "Bảo dưỡng RX",
  keySource: "Nguồn kích phát",
  audioSource: "Nguồn âm thanh",
  txFrequency: "Tần số phát",
  rxFrequency: "Tần số thu",
  txPower: "Công suất phát",
  dcVoltage: "Điện áp DC",
  acVoltage: "Điện áp AC",
  temperature: "Nhiệt độ PA",
  rxTemperature: "Nhiệt độ RX",
  psuTemperature: "Nhiệt độ PSU",
  delayMs: "Trễ mạng",
  jitterMs: "Biến thiên độ trễ",
};
const label = (p: Param, lang: Lang) =>
  `${lang === "vi" && setupLabels[p.key] ? setupLabels[p.key] + " · " : ""}` +
  `${p.unit === "system" ? "TST" : p.unit.toUpperCase()} › ${p.group} › ${p.label}`;
function Field({
  p,
  value,
  change,
  name,
}: {
  p: Param;
  value: Value;
  change: (v: Value) => void;
  name: string;
}) {
  const [edited, blur] = useState(false);
  const hint = useId();
  const options = p.options ?? (typeof p.default === "boolean" ? [true, false] : null);
  if (options)
    return (
      <select
        aria-label={name}
        value={options.indexOf(value)}
        onChange={(e) => change(options[Number(e.target.value)])}
      >
        {options.map((v, i) => (
          <option key={i} value={i}>
            {typeof v === "boolean" ? (v ? "ON" : "OFF") : v}
          </option>
        ))}
      </select>
    );
  const numeric = typeof p.default === "number";
  const invalid = edited && !validValue(p, value);
  return (
    <>
      <input
        required
        onBlur={() => blur(true)}
        type={numeric ? "number" : "text"}
        min={p.min}
        max={p.max}
        step={p.step}
        data-invalid={!validValue(p, value)}
        aria-invalid={invalid}
        aria-describedby={invalid ? hint : undefined}
        aria-label={name}
        value={Number.isNaN(value) ? "" : String(value)}
        onChange={(e) => change(numeric ? e.target.valueAsNumber : e.target.value)}
      />
      {invalid && (
        <small id={hint}>
          {numeric ? `${p.min} … ${p.max} · Δ ${p.step}` : "IPv4 · 0–255.0–255.0–255.0–255"}
        </small>
      )}
    </>
  );
}

type EditProps = { d: Definition; lang: Lang; update: (next: Definition) => void };
function Setup({ d, lang, update }: EditProps) {
  const vi = lang === "vi";
  const [search, setSearch] = useState("");
  const matches = params.filter(
    (p) =>
      !Object.hasOwn(d.values, p.key) &&
      `${label(p, lang)} ${p.key}`.toLowerCase().includes(search.toLowerCase()),
  );
  return (
    <>
      <div className={styles.line}>
        <label>
          {vi ? "Tìm tham số" : "Find a parameter"}
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        <label>
          {vi ? "Thêm giá trị ban đầu" : "Add initial value"}
          <select
            value=""
            onChange={(e) => {
              const p = matches.find((p) => p.key === e.target.value);
              if (p) update({ ...d, values: { ...d.values, [p.key]: p.default } });
            }}
          >
            <option value="">
              {vi ? "Chọn" : "Select"} ({matches.length})
            </option>
            {matches.map((p) => (
              <option key={p.key} value={p.key}>
                {label(p, lang)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {params
        .filter((p) => Object.hasOwn(d.values, p.key))
        .map((p) => (
          <div className={styles.line} key={p.key}>
            <div>
              {label(p, lang)}{" "}
              <small>
                {p.suffix} {p.min !== undefined ? `[${p.min}…${p.max}]` : ""} · PDF {p.page} · {p.fidelity}
              </small>
            </div>
            <Field
              p={p}
              name={label(p, lang)}
              value={d.values[p.key]}
              change={(v) => update({ ...d, values: { ...d.values, [p.key]: v } })}
            />
            <button
              type="button"
              onClick={() => {
                const values = { ...d.values };
                delete values[p.key];
                update({ ...d, values });
              }}
            >
              {vi ? "Mặc định" : "Reset"}
            </button>
          </div>
        ))}
      <label>
        {vi ? "Mã bàn phím mô phỏng" : "Training keypad profile"}
        <select
          value={d.accessProfile ?? ""}
          onChange={(e) => {
            const profile = e.target.value;
            const next = { ...d };
            if (profile === "TST-A" || profile === "TST-B") next.accessProfile = profile;
            else delete next.accessProfile;
            update(next);
          }}
        >
          <option value="">{vi ? "Mặc định" : "Default"}</option>
          {Object.entries(simulationCodes).map(([key, code]) => (
            <option key={key} value={key}>
              {key} · {code}
            </option>
          ))}
        </select>
      </label>
      <fieldset>
        <legend>{vi ? "Lỗi mô phỏng" : "Injected faults"}</legend>
        <div className={styles.grid}>
          {faultIds.map((k) => (
            <label key={k}>
              <input
                type="checkbox"
                checked={!!d.faults[k]}
                onChange={(e) => update({ ...d, faults: { ...d.faults, [k]: e.target.checked } })}
              />
              {deviceName(k, lang)}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>{vi ? "Đấu nối" : "Connections"}</legend>
        <div className={styles.grid}>
          {connectors.map((k) => (
            <label key={k}>
              {deviceName(k, lang)}
              <select
                value={String(d.connections[k] ?? "")}
                onChange={(e) => {
                  const connections = { ...d.connections };
                  if (!e.target.value) delete connections[k];
                  else connections[k] = e.target.value === "true";
                  update({ ...d, connections });
                }}
              >
                <option value="">TST</option>
                <option value="true">{vi ? "Cắm" : "Connected"}</option>
                <option value="false">{vi ? "Rút" : "Disconnected"}</option>
              </select>
            </label>
          ))}
        </div>
      </fieldset>
    </>
  );
}
function choices(kind: VhfStep["kind"]) {
  switch (kind) {
    case "set":
      return writable().map((p) => p.key);
    case "outage":
      return ["dc"];
    case "connect":
      return connectors;
    case "ack":
    case "inspect":
      return alarmKeys(kind);
    case "press":
      return ["front", "offline", "rrc"];
    case "release":
      return ["front", "rrc"];
    case "timeout":
      return ["front"];
    case "state":
      return finalSignals;
    default:
      return ["tx", "rx"];
  }
}
function blank(kind: VhfStep["kind"], key = choices(kind)[0]) {
  return step(
    kind,
    key,
    kind === "outage"
      ? false
      : kind === "set"
        ? params.find((p) => p.key === key)?.default
        : kind === "recall" || kind === "store"
          ? 1
          : true,
  );
}
function Rubric({ d, lang, update }: EditProps) {
  const vi = lang === "vi";
  const [candidate, pick] = useState<VhfStep>(blank("set", "txFrequency"));
  const [filter, setFilter] = useState("");
  const p = params.find((x) => x.key === candidate.key);
  const needed = requiredPermission(candidate);
  const required = d.steps.map(requiredPermission);
  const name = (key: string) => {
    const param = params.find((p) => p.key === key);
    if (param) return label(param, lang);
    return signalLabels[key]?.[vi ? 0 : 1] ?? key;
  };
  const add = () => {
    const steps = [...d.steps, candidate];
    const allowed = needed && !d.allowed.includes(needed) ? [...d.allowed, needed] : d.allowed;
    update({ ...d, steps, allowed });
  };
  return (
    <>
      <fieldset>
        <legend>{vi ? "Vị trí được phép" : "Allowed workstations"}</legend>
        <label>
          <input
            type="checkbox"
            checked={!!d.allowedPanels}
            onChange={(e) => {
              const next = { ...d };
              if (e.target.checked) next.allowedPanels = [...workstations];
              else delete next.allowedPanels;
              update(next);
            }}
          />
          {vi ? "Giới hạn vị trí thao tác" : "Limit workstations"}
        </label>
        {d.allowedPanels && (
          <div className={styles.line}>
            {workstations.map((id) => (
              <label key={id}>
                <input
                  type="checkbox"
                  checked={d.allowedPanels?.includes(id)}
                  onChange={(e) => {
                    const allowedPanels = workstations.filter((key) =>
                      key === id ? e.target.checked : d.allowedPanels?.includes(key),
                    );
                    update({ ...d, allowedPanels });
                  }}
                />
                {workstationName(id, lang)}
              </label>
            ))}
          </div>
        )}
      </fieldset>
      <ol className={styles.list}>
        {d.steps.map((s, i) => (
          <li key={i}>
            <div className={styles.line}>
              <div>
                {stepLabel(s, lang, d.allowedPanels)}
                {d.allowedPanels && !stepWorkstations(s, d.allowedPanels).length && (
                  <small>{vi ? "Chưa cấp vị trí phù hợp." : "No matching workstation selected."}</small>
                )}
              </div>
              <button
                type="button"
                disabled={i === 0}
                onClick={() => {
                  const steps = d.steps.slice();
                  steps.splice(i, 1);
                  steps.splice(i - 1, 0, s);
                  update({ ...d, steps });
                }}
              >
                {vi ? "Lên" : "Up"}
              </button>
              <button
                type="button"
                onClick={() => {
                  pick(s);
                  update({ ...d, steps: d.steps.filter((_, j) => j !== i) });
                }}
              >
                {vi ? "Bỏ bước" : "Remove"}
              </button>
            </div>
          </li>
        ))}
      </ol>
      <fieldset>
        <legend>{vi ? "Thêm tiêu chí" : "Add criterion"}</legend>
        <div className={styles.line}>
          <label>
            {vi ? "Thao tác" : "Action"}
            <select
              value={candidate.kind}
              onChange={(e) => {
                const kind = stepKinds.find((k) => k === e.target.value);
                if (kind) pick(blank(kind));
              }}
            >
              {stepKinds.map((k) => (
                <option value={k} key={k}>
                  {actions[k][vi ? 0 : 1]}
                </option>
              ))}
            </select>
          </label>
          <label>
            {vi ? "Đối tượng" : "Target"}
            <select value={candidate.key} onChange={(e) => pick(blank(candidate.kind, e.target.value))}>
              {choices(candidate.kind).map((k) => (
                <option key={k} value={k}>
                  {k === "rrc" && (candidate.kind === "press" || candidate.kind === "release")
                    ? (d.allowedPanels ?? workstations).filter((id) => id === "rrc" || id === "vcs")
                        .map((id) => workstationName(id, lang)).join(" / ") || "RRC / VCS"
                    : candidate.kind === "set" || candidate.kind === "state" ? name(k) : deviceName(k, lang)}
                </option>
              ))}
            </select>
          </label>
          {candidate.kind === "set" && p ? (
            <>
              <label>
                {vi ? "Giá trị" : "Value"} {p.suffix}
                <Field
                  p={p}
                  name={label(p, lang)}
                  value={candidate.value}
                  change={(value) => pick({ ...candidate, value })}
                />
              </label>
              {typeof p.default === "number" && !p.options && !p.key.endsWith("Frequency") && (
                <label>
                  {vi ? "Đến (tùy chọn)" : "To (optional)"}
                  <input
                    type="number"
                    min={p.min}
                    max={p.max}
                    step={p.step}
                    value={candidate.max ?? ""}
                    onChange={(e) => {
                      const next = { ...candidate };
                      if (e.target.value) next.max = e.target.valueAsNumber;
                      else delete next.max;
                      pick(next);
                    }}
                  />
                </label>
              )}
            </>
          ) : candidate.kind === "recall" || candidate.kind === "store" ? (
            <label>
              CH
              <input
                type="number"
                min={1}
                max={100}
                value={Number(candidate.value) || ""}
                onChange={(e) => pick({ ...candidate, value: Number(e.target.value) })}
              />
            </label>
          ) : (
            ["state", "power", "connect"].includes(candidate.kind) && (
              <label>
                {vi ? "Trạng thái" : "State"}
                <select
                  value={String(candidate.value)}
                  onChange={(e) => pick({ ...candidate, value: e.target.value === "true" })}
                >
                  <option value="true">ON</option>
                  <option value="false">OFF</option>
                </select>
              </label>
            )
          )}
          <button
            type="button"
            onClick={add}
            disabled={
              d.steps.length >= 32 || (candidate.kind === "set" && (!p || !validValue(p, candidate.value)))
            }
          >
            {vi ? "Thêm bước" : "Add step"}
          </button>
        </div>
        {needed && !d.allowed.includes(needed) && (
          <p>
            {vi ? "Thêm bước sẽ cấp quyền" : "Adding this step also grants"}: {needed}
          </p>
        )}
        <small>
          {vi
            ? "Chấm thao tác theo thứ tự, sau đó kiểm tra trạng thái cuối. Mỗi tiêu chí có trọng số bằng nhau."
            : "Actions are checked in order, followed by final conditions. Each check has equal weight."}
        </small>
      </fieldset>
      <fieldset>
        <legend>{vi ? "Quyền sửa" : "Allowed controls"}</legend>
        <div className={styles.line}>
          {d.allowed.map((k) => (
            <label key={k}>
              <input
                type="checkbox"
                checked
                disabled={required.includes(k)}
                onChange={() => update({ ...d, allowed: d.allowed.filter((key) => key !== k) })}
              />
              {k}
            </label>
          ))}
        </div>
        <div className={styles.line}>
          <input
            type="search"
            aria-label={vi ? "Tìm quyền" : "Find permission"}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
          <select
            aria-label={vi ? "Cấp thêm quyền" : "Grant permission"}
            value=""
            onChange={(e) => update({ ...d, allowed: [...d.allowed, e.target.value] })}
          >
            <option value="" disabled>
              {vi ? "Cấp thêm quyền" : "Grant permission"}
            </option>
            {permissions()
              .filter(
                (k) =>
                  !d.allowed.includes(k) && `${name(k)} ${k}`.toLowerCase().includes(filter.toLowerCase()),
              )
              .map((k) => (
                <option key={k} value={k}>
                  {name(k)} · {k}
                </option>
              ))}
          </select>
        </div>
      </fieldset>
    </>
  );
}
export function Wizard({
  initial,
  lang,
  busy,
  save,
  cancel,
  preview,
  creating,
}: {
  initial: Definition;
  lang: Lang;
  busy: boolean;
  save: (d: Definition) => void;
  cancel: () => void;
  preview: (d: Definition) => React.ReactNode;
  creating: boolean;
}) {
  const vi = lang === "vi";
  const [d, update] = useState(initial);
  const [page, go] = useState(0);
  const [attempted, attempt] = useState(false);
  const heading = useRef<HTMLLIElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, [page]);
  const [sample, setSample] = useState("");
  const [show, toggle] = useState(false);
  const pages = vi
    ? ["Đề bài", "Trạng thái ban đầu", "Đáp án & chấm điểm", "Xem lại"]
    : ["Task", "Initial state", "Answer & grading", "Review"];
  const textOK = [d.title, d.titleEn, d.description, d.descriptionEn, d.reference].every((x) => x.trim());
  const valid =
    page === 0
      ? textOK
      : page === 1
        ? Object.entries(d.values).every(([k, v]) => params.some((p) => p.key === k && validValue(p, v)))
        : !!parseVhfScenarioDefinition(d);
  return (
    <section className={styles.sheet}>
      <ol className={styles.steps}>
        {pages.map((title, i) => (
          <li
            ref={page === i ? heading : undefined}
            tabIndex={-1}
            key={title}
            aria-current={page === i ? "step" : undefined}
          >
            {i + 1}. {title}
          </li>
        ))}
      </ol>
      <form
        method="post"
        action="/api/scenario-parameters"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (busy) return;
          if (!valid) {
            attempt(true);
            const invalid = e.currentTarget.querySelector<HTMLElement>(
              "[data-invalid=true],input:invalid,textarea:invalid,select:invalid",
            );
            invalid?.focus();
            if (!invalid) heading.current?.focus();
            return;
          }
          attempt(false);
          if (page === 3) save(d);
          else go(page + 1);
        }}
      >
        <fieldset disabled={busy} className={styles.body}>
          <legend className="sr-only">{pages[page]}</legend>
          {page === 0 && (
            <>
              {creating && (
                <label>
                  {vi ? "Mẫu huấn luyện" : "Training template"}
                  <select
                    value={sample}
                    onChange={(e) => {
                      setSample(e.target.value);
                      const source = samples.find((x) => x.id === e.target.value) ?? initial;
                      update({ ...source, id: initial.id });
                    }}
                  >
                    <option value="">{vi ? "Tự soạn" : "Blank"}</option>
                    {samples.map((x) => (
                      <option value={x.id} key={x.id}>
                        {titleOf(x, lang)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <div className={styles.grid}>
                <label>
                  {vi ? "Tên bài" : "Title"} (VI)
                  <input
                    required
                    maxLength={180}
                    value={d.title}
                    onChange={(e) => update({ ...d, name: e.target.value, title: e.target.value })}
                  />
                </label>
                <label>
                  {vi ? "Tên bài" : "Title"} (EN)
                  <input
                    required
                    maxLength={180}
                    value={d.titleEn}
                    onChange={(e) => update({ ...d, titleEn: e.target.value })}
                  />
                </label>
              </div>
              <div className={styles.grid}>
                <label>
                  {vi ? "Mục tiêu và triệu chứng" : "Objective and symptoms"} (VI)
                  <textarea
                    required
                    maxLength={2000}
                    value={d.description}
                    onChange={(e) => update({ ...d, description: e.target.value })}
                  />
                </label>
                <label>
                  {vi ? "Mục tiêu và triệu chứng" : "Objective and symptoms"} (EN)
                  <textarea
                    required
                    maxLength={2000}
                    value={d.descriptionEn}
                    onChange={(e) => update({ ...d, descriptionEn: e.target.value })}
                  />
                </label>
              </div>
              <div className={styles.line}>
                <label>
                  {vi ? "Độ khó" : "Difficulty"}
                  <select
                    value={d.difficulty}
                    onChange={(e) => {
                      const difficulty = e.target.value;
                      if (
                        difficulty === "basic" ||
                        difficulty === "intermediate" ||
                        difficulty === "advanced"
                      )
                        update({ ...d, difficulty });
                    }}
                  >
                    {Object.entries(difficultyNames[lang]).map(([k, v]) => (
                      <option value={k} key={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  {vi ? "Căn cứ tài liệu" : "Manual reference"}
                  <input
                    required
                    value={d.reference}
                    maxLength={240}
                    onChange={(e) => update({ ...d, reference: e.target.value })}
                  />
                </label>
              </div>
            </>
          )}
          {page === 1 && <Setup d={d} lang={lang} update={update} />}
          {page === 2 && <Rubric d={d} lang={lang} update={update} />}
          {page === 3 && (
            <>
              <h2>{titleOf(d, lang)}</h2>
              <p>{taskOf(d, lang)}</p>
              <small>{d.reference}</small>
              <p>
                {vi ? "Ban đầu" : "Initial"}: {d.accessProfile}{" "}
                {Object.entries({ ...d.values, ...d.connections, ...d.faults })
                  .map(([k, v]) => `${k}=${v}`)
                  .join(" · ") || "TST"}
              </p>
              {d.allowedPanels && <p>{workstationSummary(d.allowedPanels, lang)}</p>}
              <p>
                {vi ? "Quyền sửa" : "Permissions"}: {d.allowed.join(", ") || "—"}
              </p>
              <ol className={styles.list}>
                {d.steps.map((s, i) => (
                  <li key={i}>{stepLabel(s, lang, d.allowedPanels)}</li>
                ))}
              </ol>
              <p>
                {vi
                  ? "Lưu bản nguồn không tự cập nhật các bản đã công bố."
                  : "Saving the source does not update published copies."}
              </p>
              <button type="button" aria-expanded={show} onClick={() => toggle(!show)}>
                {show ? (vi ? "Đóng xem trước" : "Close preview") : vi ? "Xem trước" : "Preview"}
              </button>
            </>
          )}
          {attempted && !valid && (
            <p role="alert">
              {page === 0
                ? vi
                  ? "Nhập đề bài bằng cả hai ngôn ngữ."
                  : "Complete both languages."
                : d.allowedPanels && (!d.allowedPanels.length || d.steps.some((s) => !stepWorkstations(s, d.allowedPanels ?? []).length))
                  ? vi
                    ? "Chọn vị trí thao tác phù hợp cho từng tiêu chí."
                    : "Select a suitable workstation for each criterion."
                : vi
                  ? "Kiểm tra giới hạn, quyền và ít nhất một thao tác bắt buộc."
                  : "Check the limits, permissions and at least one required action."}
            </p>
          )}
          <div className={styles.line}>
            <button type="button" onClick={cancel}>
              {vi ? "Hủy" : "Cancel"}
            </button>
            {page > 0 && (
              <button
                type="button"
                onClick={() => {
                  toggle(false);
                  attempt(false);
                  go(page - 1);
                }}
              >
                {vi ? "Quay lại" : "Back"}
              </button>
            )}
            <button type="submit" className={styles.primary}>
              {page === 3 ? (vi ? "Lưu kịch bản" : "Save scenario") : vi ? "Tiếp theo" : "Next"}
            </button>
          </div>
        </fieldset>
      </form>
      {show && page === 3 && preview(d)}
    </section>
  );
}
