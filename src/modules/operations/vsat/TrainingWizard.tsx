"use client";
import { useEffect, useId, useRef, useState } from "react";
import { faultIds, params, catalog, validValue, type Param, type Value } from "./engine";
import {
  firstNoOp,
  applies,
  choices,
  defaults,
  display,
  permission,
  permissions,
  parseVsatScenarioDefinition,
  samples,
  stepKinds,
  stepLabel,
  targetLabel,
  validStep,
  verbs,
  type VsatScenarioDefinition as Definition,
  type Step,
  type Targets,
} from "./scenario";
import styles from "../vhf/Training.module.css";
export type Lang = "vi" | "en";
export const titleOf = (d: Definition, lang: Lang) => (lang === "vi" ? d.title : d.titleEn);
export const taskOf = (d: Definition, lang: Lang) => (lang === "vi" ? d.description : d.descriptionEn);
export const difficultyNames = {
  vi: { basic: "Cơ bản", intermediate: "Trung bình", advanced: "Nâng cao" },
  en: { basic: "Basic", intermediate: "Intermediate", advanced: "Advanced" },
};

const label = (p: Param, lang: Lang) => `${display(p.unit, lang)} · ${lang === "vi" ? p.vi : p.label}`;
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
  const invalid = edited && !validValue(p.key, value);
  return (
    <>
      <input
        required
        onBlur={() => blur(true)}
        type={numeric ? "number" : "text"}
        min={p.min}
        max={p.max}
        step={p.step}
        data-invalid={!validValue(p.key, value)}
        aria-invalid={invalid}
        aria-describedby={invalid ? hint : undefined}
        aria-label={name}
        value={Number.isNaN(value) ? "" : String(value)}
        onChange={(e) => change(numeric ? e.target.valueAsNumber : e.target.value)}
      />
      {invalid && (
        <small id={hint}>
          {numeric ? `${p.min} … ${p.max} · Δ ${p.step}` : "TST · 192.0.2.1 … 192.0.2.254"}
        </small>
      )}
    </>
  );
}

type EditProps = { d: Definition; lang: Lang; update: (next: Definition) => void };
function Setup({ d, lang, update }: EditProps) {
  const vi = lang === "vi";
  const [fault, pick] = useState("");
  const [search, setSearch] = useState("");
  const matches = params.filter(
    (p) =>
      applies(p.unit, d.chain) &&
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
                {p.suffix} {p.min !== undefined ? `[${p.min}…${p.max}]` : ""} · PDF {p.page} ·{" "}
                {p.fidelity}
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
      <fieldset>
        <legend>{vi ? "Lỗi cố định trong lượt" : "Persistent faults"}</legend>
        <div className={styles.line}>
          <label>
            {vi ? "Tiêm lỗi" : "Inject fault"}
            <select value={fault} onChange={(e) => pick(e.target.value)}>
              <option value="">{vi ? "Chọn" : "Select"}</option>
              {faultIds
                .filter((k) => !d.faults[k])
                .map((k) => (
                  <option value={k} key={k}>
                    {display(k, lang)}
                  </option>
                ))}
            </select>
          </label>
          <button
            type="button"
            disabled={!fault}
            onClick={() => {
              update({ ...d, faults: { ...d.faults, [fault]: true } });
              pick("");
            }}
          >
            {vi ? "Thêm lỗi" : "Add fault"}
          </button>
        </div>
        {Object.keys(d.faults)
          .filter((k) => d.faults[k])
          .map((k) => (
            <div key={k} className={styles.line}>
              <div>{display(k, lang)}</div>
              <button
                type="button"
                onClick={() => {
                  const faults = { ...d.faults };
                  delete faults[k];
                  update({ ...d, faults });
                }}
              >
                {vi ? "Bỏ lỗi" : "Remove fault"}
              </button>
            </div>
          ))}
        <small>
          {vi
            ? "Học viên không thể gỡ lỗi cố định. Nếu cần khôi phục, hãy chọn lỗi cấu hình hoặc rút cáp."
            : "Learners cannot clear persistent faults. Use a configuration error or disconnect a cable for recovery tasks."}
        </small>
      </fieldset>
      <fieldset>
        <legend>{vi ? "Đấu nối" : "Connections"}</legend>
        <div className={styles.grid}>
          {choices("connect", d.chain).map((k) => (
            <label key={k}>
              {display(k, lang)}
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
function draft(kind: Step["kind"], d: Definition, key = choices(kind, d.chain)[0]): Step {
  return { kind, key, value: kind === "set" ? (catalog.get(key)?.default ?? true) : true };
}
function TargetsEditor({ d, lang, update }: EditProps) {
  const vi = lang === "vi";
  const t = d.targets;
  const change = (patch: Partial<Targets>) => update({ ...d, targets: { ...t, ...patch } });
  const bounds = [
    ["maxAlarms", "Cảnh báo tối đa", "Maximum active alarms", 0, 100],
    ["minThroughput", "Tải tối thiểu (kb/s)", "Minimum traffic (kb/s)", 0, 32768],
    ["maxLoss", "Mất gói tối đa (%)", "Maximum loss (%)", 0, 100],
    ["minMargin", "Dự trữ tối thiểu (dB)", "Minimum margin (dB)", -100, 100],
  ] as const;
  return (
    <fieldset>
      <legend>{vi ? "Điều kiện cuối" : "Final targets"}</legend>
      <div className={styles.line}>
        {(["tx", "rx", "service", "burst"] as const)
          .filter((k) => k !== "burst" || d.chain === "tdma")
          .map((k) => (
            <label key={k}>
              <input
                type="checkbox"
                checked={t[k]}
                onChange={(e) => {
                  const value = e.target.checked;
                  change(
                    k === "service"
                      ? value
                        ? {
                            service: true,
                            rx: true,
                            tx: true,
                            minThroughput: Math.max(1, t.minThroughput),
                          }
                        : { service: false, minThroughput: 0, maxLoss: 100, burst: false }
                      : { [k]: value },
                  );
                }}
              />
              {k === "service" ? (vi ? "Dịch vụ" : "Service") : k.toUpperCase()}
            </label>
          ))}
      </div>
      <div className={styles.grid}>
        {bounds.map(([k, v, e, min, max]) => (
          <label key={k}>
            {vi ? v : e}
            <input
              type="number"
              min={min}
              max={max}
              step={1}
              required
              value={Number.isNaN(t[k]) ? "" : t[k]}
              onChange={(e) => change({ [k]: e.target.valueAsNumber })}
            />
          </label>
        ))}
        <label>
          {vi ? "Tuyến dự phòng bắt buộc" : "Required standby"}
          <select
            value={t.backup}
            onChange={(e) => change({ backup: e.target.value as Targets["backup"] })}
          >
            <option value="either">{vi ? "Không bắt buộc" : "Optional"}</option>
            {choices("switch", d.chain).map((k) => (
              <option value={k} key={k}>
                {display(k, lang)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <small>
        {vi
          ? "Dịch vụ cần cả TX, RX và lưu lượng dương. Burst yêu cầu dịch vụ, đồng bộ và hàng đợi trống."
          : "Service requires both TX and RX and positive traffic. Burst requires service, sync and an empty queue."}
      </small>
    </fieldset>
  );
}
function Rubric(props: EditProps) {
  const { d, lang, update } = props;
  const vi = lang === "vi";
  const [step, edit] = useState(() => draft("inspect", d));
  const needed = permission(step);
  const param = step.kind === "set" ? catalog.get(step.key) : undefined;
  const name = (key: string) => {
    const p = catalog.get(key);
    return p
      ? label(p, lang)
      : stepKinds.includes(key as Step["kind"])
        ? verbs[key as Step["kind"]][vi ? 0 : 1]
        : display(key, lang);
  };
  return (
    <>
      <fieldset>
        <legend>
          {vi ? "Thứ tự thao tác" : "Action order"} · {d.steps.length}/24
        </legend>
        <ol className={styles.list}>
          {d.steps.map((s, i) => (
            <li key={i}>
              <div className={styles.line}>
                <div>{stepLabel(s, lang)}</div>
                <button
                  type="button"
                  disabled={!i}
                  onClick={() => {
                    const steps = [...d.steps];
                    [steps[i - 1], steps[i]] = [steps[i], steps[i - 1]];
                    update({ ...d, steps });
                  }}
                >
                  {vi ? "Lên" : "Up"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    edit(s);
                    update({ ...d, steps: d.steps.filter((_, j) => j !== i) });
                  }}
                >
                  {vi ? "Gỡ để sửa" : "Remove to edit"}
                </button>
              </div>
            </li>
          ))}
        </ol>
        <div className={styles.line}>
          <label>
            {vi ? "Thao tác" : "Action"}
            <select value={step.kind} onChange={(e) => edit(draft(e.target.value as Step["kind"], d))}>
              {stepKinds.map((k) => (
                <option key={k} value={k}>
                  {verbs[k][vi ? 0 : 1]}
                </option>
              ))}
            </select>
          </label>
          <label>
            {vi ? "Đối tượng" : "Object"}
            <select value={step.key} onChange={(e) => edit(draft(step.kind, d, e.target.value))}>
              {choices(step.kind, d.chain).map((k) => (
                <option key={k} value={k}>
                  {step.kind === "set" ? name(k) : display(k, lang)}
                </option>
              ))}
            </select>
          </label>
          {param && (
            <label>
              {vi ? "Giá trị đích" : "Target value"}
              <Field
                key={param.key}
                p={param}
                name={vi ? "Giá trị đích" : "Target value"}
                value={step.value}
                change={(value) => edit({ ...step, value })}
              />
            </label>
          )}
          {(step.kind === "switch" || step.kind === "connect") && (
            <label>
              {vi ? "Trạng thái" : "State"}
              <select
                value={String(step.value)}
                onChange={(e) => edit({ ...step, value: e.target.value === "true" })}
              >
                <option value="true">
                  {step.kind === "switch" ? "Standby" : vi ? "Cắm" : "Connect"}
                </option>
                <option value="false">
                  {step.kind === "switch" ? "Main" : vi ? "Rút" : "Disconnect"}
                </option>
              </select>
            </label>
          )}
          <button
            type="button"
            disabled={!validStep(step, d.chain) || d.steps.length >= 24}
            onClick={() =>
              update({
                ...d,
                steps: [...d.steps, step],
                allowed: needed ? [...new Set([...d.allowed, needed])] : d.allowed,
              })
            }
          >
            {vi ? "Thêm bước" : "Add step"}
          </button>
        </div>
        {needed && (
          <small>
            {vi ? "Thêm bước sẽ cấp quyền" : "Adding grants permission"}: {name(needed)}.{" "}
            {vi ? "Gỡ bước không tự thu hồi quyền." : "Removing a step does not revoke permission."}
          </small>
        )}
      </fieldset>
      <details>
        <summary>
          {vi ? "Quyền thao tác" : "Permissions"} · {d.allowed.length}
        </summary>
        <div className={styles.grid}>
          {permissions(d.chain).map((key) => (
            <label key={key}>
              <input
                type="checkbox"
                checked={d.allowed.includes(key)}
                disabled={d.steps.some((s) => permission(s) === key)}
                onChange={(e) =>
                  update({
                    ...d,
                    allowed: e.target.checked ? [...d.allowed, key] : d.allowed.filter((k) => k !== key),
                  })
                }
              />
              {name(key)}
            </label>
          ))}
        </div>
      </details>
      <TargetsEditor {...props} />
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
  const textOK = [d.title, d.titleEn, d.description, d.descriptionEn, d.reference].every((x) =>
    x.trim(),
  );
  const noOp = page === 2 ? firstNoOp(d) : -1;
  const valid =
    page === 0
      ? textOK &&
        Number.isSafeInteger(d.timeLimitSeconds) &&
        d.timeLimitSeconds >= 5 &&
        d.timeLimitSeconds <= 14400
      : page === 1
        ? Object.entries(d.values).every(([k, v]) =>
            params.some((p) => p.key === k && validValue(p.key, v)),
          )
        : !!parseVsatScenarioDefinition(d);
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
                  {vi ? "Chuỗi" : "Chain"}
                  <select
                    value={d.chain}
                    onChange={(e) => {
                      const chain = e.target.value === "tdma" ? "tdma" : "scpc";
                      if (
                        (d.steps.length ||
                          Object.keys(d.values).length ||
                          Object.keys(d.connections).length ||
                          Object.keys(d.faults).length ||
                          d.allowed.length) &&
                        !window.confirm(
                          vi
                            ? "Đổi chuỗi sẽ đặt lại cấu hình, lỗi và tiêu chí. Tiếp tục?"
                            : "Changing chain resets setup, faults and grading. Continue?",
                        )
                      )
                        return;
                      setSample("");
                      update({
                        ...d,
                        chain,
                        values: {},
                        connections: {},
                        faults: {},
                        allowed: [],
                        steps: [],
                        targets: { ...defaults },
                      });
                    }}
                  >
                    <option value="scpc">SCPC</option>
                    <option value="tdma">TDM/TDMA</option>
                  </select>
                </label>
                <label>
                  {vi ? "Giới hạn mô phỏng (s)" : "Simulation limit (s)"}
                  <input
                    required
                    type="number"
                    min={5}
                    max={14400}
                    step={1}
                    value={Number.isNaN(d.timeLimitSeconds) ? "" : d.timeLimitSeconds}
                    onChange={(e) => update({ ...d, timeLimitSeconds: e.target.valueAsNumber })}
                  />
                </label>
              </div>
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
                {vi ? "Ban đầu" : "Initial"}: {d.chain.toUpperCase()} · {d.timeLimitSeconds} s{" "}
                {Object.entries({ ...d.values, ...d.connections, ...d.faults })
                  .map(([k, v]) => `${k}=${v}`)
                  .join(" · ") || "TST"}
              </p>
              <p>
                {vi ? "Quyền sửa" : "Permissions"}: {d.allowed.join(", ") || "—"}
              </p>
              <p>{targetLabel(d.targets, lang)}</p>
              <ol className={styles.list}>
                {d.steps.map((s, i) => (
                  <li key={i}>{stepLabel(s, lang)}</li>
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
              {noOp >= 0
                ? vi
                  ? `Bước ${noOp + 1} không thay đổi giá trị. Hãy sửa giá trị đầu hoặc đích.`
                  : `Step ${noOp + 1} makes no change. Edit the initial or target value.`
                : page === 1
                  ? vi
                    ? "Kiểm tra giá trị ban đầu, đơn vị và bước điều chỉnh."
                    : "Check the initial values, units and increments."
                  : page === 0
                    ? vi
                      ? "Nhập đề bằng hai ngôn ngữ, căn cứ và thời gian (5–14400 s)."
                      : "Complete both languages, reference and time (5–14400 s)."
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
