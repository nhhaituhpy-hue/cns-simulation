"use client";
import { useEffect, useMemo, useRef, useState, useId } from "react";
import type { ScenarioParametersModuleId } from "@/lib/scenario-parameters";
import type { StoredScenarioParameters } from "@/lib/scenario-parameters-storage";
import type {
  JsonValue,
  AuthoringField,
} from "@/lib/ai/scenario-authoring/types";
import { Button } from "@/components/ui/button";
import { AiAuthoringField as Field, valueLabel } from "./ai-authoring-field";
import { selexReferenceCriterionIds } from "@/lib/scenario-exams/hardware-presentation";
import { dvor220SearchTerms, dvor220Source, isDvor220SourceFlag } from "./dvor220-source";
import { DiagnosisEditor } from "./guided-diagnosis";
import {
  suggestions,
  switchMode,
  diagnosis,
  readable,
  examples,
  resolveGuide,
  startGuide,
  type Guide,
  type Values,
} from "./guided-model";
import css from "./guided.module.css";

type Props = {
  moduleId: ScenarioParametersModuleId;
  source: StoredScenarioParameters | null;
  onClose: () => void;
  onSaved: (name: string) => void;
};
const steps = ["Đề bài", "Trạng thái ban đầu", "Đáp án & chấm điểm", "Xem lại"];
const message = (e: unknown) =>
  e instanceof Error ? e.message : "Không thể kiểm tra kịch bản.";
function initial({ moduleId, source }: Props) {
  try {
    return startGuide(moduleId, source?.definition);
  } catch (e) {
    return message(e);
  }
}
export function GuidedScenarioDialog(props: Props) {
  const [init] = useState(() => initial(props));
  const modal = useRef<HTMLDialogElement>(null);
  const title = useId();
  const savingRef = useRef(false);
  const dirtyRef = useRef(false);
  useEffect(() => {
    const el = modal.current!;
    if (!el.open) el.showModal();
  }, []);
  function close() {
    if (
      !savingRef.current &&
      (!dirtyRef.current || window.confirm("Bỏ các thay đổi chưa lưu?"))
    ) {
      modal.current?.close();
      props.onClose();
    }
  }
  return (
    <dialog
      className={css.modal}
      ref={modal}
      aria-labelledby={title}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <header>
        <h2 id={title}>
          {props.source ? "Sửa kịch bản" : "Tạo kịch bản"} ·{" "}
          {typeof init === "string" ? props.moduleId : init.form.label}
        </h2>
        <button type="button" aria-label="Đóng" onClick={close}>
          ×
        </button>
      </header>
      {typeof init === "string" ? (
        <p role="alert">
          Không thể mở bản này trong trình hướng dẫn. Có thể dùng Sửa nhanh hoặc
          mở simulator. {init}
        </p>
      ) : (
        <Editor {...props} init={init} savingRef={savingRef} dirtyRef={dirtyRef} />
      )}
    </dialog>
  );
}
function Editor({
  moduleId,
  source,
  onSaved,
  init,
  savingRef,
  dirtyRef,
}: Props & {
  init: Guide;
  savingRef: { current: boolean };
  dirtyRef: { current: boolean };
}) {
  const options = useMemo(() => examples(moduleId), [moduleId]);
  const [g, set] = useState(init);
  const [step, go] = useState(0);
  const [error, fail] = useState("");
  const [busy, lock] = useState(false);
  const [review, show] = useState<ReturnType<typeof resolveGuide>>();
  const panel = useRef<HTMLDivElement>(null);
  const fields = g.form.fields;
  const { name, description, difficulty } = { ...g.base, ...g.changes } as {
    name: string;
    description: string;
    difficulty: string;
  };
  function update(changes: Values) {
    dirtyRef.current = true;
    fail("");
    set({ ...g, changes: { ...g.changes, ...changes } });
  }
  function choose(key: string) {
    if (
      dirtyRef.current &&
      !window.confirm("Thay cấu hình và đề bài đang soạn bằng mẫu khác?")
    )
      return;
    try {
      set(startGuide(moduleId, undefined, key, g.base.id));
      dirtyRef.current = false;
      fail("");
    } catch (e) {
      fail(message(e));
    }
  }
  function value(f: AuthoringField) {
    return Object.hasOwn(g.changes, f.id) ? g.changes[f.id] : f.value;
  }
  function control(f: AuthoringField) {
    const source = moduleId === "dvor-220" ? dvor220Source(f, fields) : undefined;
    if (source) {
      const { flag, station, tx, title, label } = source;
      const inherited = value(flag) === true;
      const help = inherited
        ? `Đang dùng giá trị trạm. Chọn “Riêng ${tx}” để chỉnh tại đây.`
        : `Chỉ áp dụng cho ${tx}. Giá trị trạm: ${valueLabel(value(station), station.schema)}.`;
      return (
        <div key={f.id} className={css.control} role="group" aria-label={`Thiết lập ${label} · ${tx}`}>
          <label className="mb-3 text-sm">
            Nguồn {title} {tx}
            <select
              aria-label={`Nguồn ${title} ${tx} · ${label}`}
              value={inherited ? "station" : "individual"}
              disabled={flag.schema.readOnly}
              onChange={e => update({ [flag.id]: e.target.value === "station" })}
            >
              <option value="station">Theo trạm</option>
              <option value="individual">Riêng {tx}</option>
            </select>
          </label>
          <Field schema={{ ...f.schema, label: `${label} · ${tx}`, help }}
            value={value(inherited ? station : f)} disabled={inherited}
            onChange={v => update({ [f.id]: v })} />
        </div>
      );
    }
    return (
      <div className={css.control} key={f.id}>
        {f.id.startsWith("configuration.") && <small>{f.group}</small>}
        <Field
          schema={f.schema}
          value={value(f)}
          onChange={(v: JsonValue) => update({ [f.id]: v })}
        />
      </div>
    );
  }
  function navigate(n: number) {
    if (busy) return;
    fail("");
    if (n > 0 && (!name.trim() || !description.trim())) {
      fail("Nhập tên kịch bản và đề bài cho thí sinh.");
      return;
    }
    if (n === 3) {
      try {
        show(resolveGuide(g));
      } catch (e) {
        fail(message(e));
        return;
      }
    }
    go(n);
    if (panel.current) {
      panel.current.scrollTop = 0;
      panel.current.focus();
    }
  }
  async function save() {
    if (!review || savingRef.current) return;
    savingRef.current = true;
    lock(true);
    fail("");
    try {
      const { definition } = review;
      if (source && !source.revision)
        throw Error("Thiếu phiên bản. Hãy tải lại danh sách trước khi sửa.");
      const response = await fetch("/api/scenario-parameters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          moduleId,
          definition,
          ...(source
            ? {
                expectedRevision: source.revision,
                expectedRowId: source.id,
                sourceFileName: source.sourceFileName,
              }
            : {}),
        }),
      });
      const payload = await response.json();
      if (!response.ok) throw Error(payload.error ?? "Không thể lưu kịch bản.");
      if (!payload.success || payload.scenario?.scenarioId !== definition.id)
        throw Error(
          "Chưa xác nhận được kết quả. Kiểm tra danh sách trước khi thử lại.",
        );
      onSaved(definition.name);
    } catch (e) {
      fail(
        e instanceof TypeError || e instanceof SyntaxError
          ? "Chưa xác nhận được kết quả. Kiểm tra danh sách trước khi thử lại."
          : message(e),
      );
      savingRef.current = false;
      lock(false);
    }
  }
  const tips = useMemo(
    () =>
      step === 2
        ? suggestions(g)
            .slice(0, 5)
            .filter((t) => {
              try {
                resolveGuide({ ...g, changes: { ...g.changes, ...t.changes } });
                return true;
              } catch {
                return false;
              }
            })
        : [],
    [g, step],
  );
  const reference = selexReferenceCriterionIds(moduleId, review?.definition);
  const diagField = fields.find((f) => f.id === "diagnosis");
  const diag = diagnosis(g);
  function mode(combined: boolean) {
    dirtyRef.current = true;
    fail("");
    set(switchMode(g, combined));
  }
  const criteria = fields.filter((f) => f.id.startsWith("successCriteria"));
  const inputs = fields.filter(
    (f) =>
      !f.schema.readOnly &&
      !(moduleId === "dvor-220" && isDvor220SourceFlag(f)) &&
      ![
        "metadata",
        "diagnosis",
        "permissions",
        "criteria",
        "success-criteria",
      ].includes(f.sectionId),
  );
  return (
    <>
      <nav aria-label="Các bước soạn kịch bản">
        {steps.map((label, i) => (
          <button
            key={label}
            disabled={busy}
            aria-current={i === step ? "step" : undefined}
            onClick={() => navigate(i)}
          >
            <span>{i + 1}</span>
            {label}
          </button>
        ))}
      </nav>
      <div className={css.panel} ref={panel} tabIndex={-1}>
        {step === 0 && (
          <>
            {!source && (
              <label>
                Mẫu tình huống
                <select
                  value={g.template}
                  onChange={(e) => choose(e.target.value)}
                >
                  <option value="">Tự thiết lập từ cấu hình chuẩn</option>
                  {options.map((t) => (
                    <option key={t.templateId} value={t.templateId}>
                      {t.templateId === "carrier-9960"
                        ? "Sóng mang và 9960 Hz thấp"
                        : t.title}
                      {t.hardware ? " · Có phần cứng" : ""}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className={css.row}>
              <label>
                Tên kịch bản
                <textarea
                  className={css.name}
                  rows={1}
                  maxLength={200}
                  value={name}
                  onChange={(e) => update({ name: e.target.value })}
                />
              </label>
              <label>
                Độ khó
                <select
                  value={difficulty}
                  onChange={(e) => update({ difficulty: e.target.value })}
                >
                  <option value="basic">Cơ bản</option>
                  <option value="intermediate">Trung bình</option>
                  <option value="advanced">Nâng cao</option>
                </select>
              </label>
            </div>
            <label>
              Đề bài cho thí sinh
              <textarea
                rows={3}
                maxLength={2000}
                value={description}
                onChange={(e) => update({ description: e.target.value })}
              />
            </label>
            {diagField && (
              <fieldset className={css.modes}>
                <legend>Yêu cầu xử lý</legend>
                <label>
                  <input
                    type="radio"
                    name="mode"
                    checked={!g.combined}
                    onChange={() => mode(false)}
                  />
                  Chỉ PMDT
                </label>
                <label>
                  <input
                    name="mode"
                    type="radio"
                    checked={g.combined}
                    onChange={() => mode(true)}
                  />
                  PMDT + phần cứng
                </label>
              </fieldset>
            )}
            <p className={css.hint}>
              {source
                ? "Giữ nguyên mã kịch bản. Có thể chuyển thẳng đến phần cần sửa."
                : g.template
                  ? "Đã điền trạng thái và tiêu chí theo mẫu. Kiểm tra lại đề bài trước khi lưu."
                  : "Chọn mẫu để điền sẵn thông số, hoặc tự thiết lập. Chỉ mô tả triệu chứng, không nêu đáp án."}
            </p>
          </>
        )}
        {step === 1 && <Inputs fields={inputs} g={g} control={control} />}
        {step === 2 && (
          <>
            {diagField && (
              <DiagnosisEditor
                g={g}
                field={diagField}
                change={(v) => update({ diagnosis: v })}
              />
            )}
            {tips.length > 0 && (
              <div className={css.hint}>
                <strong>Gợi ý theo cấu hình chuẩn của simulator</strong>
                {tips.slice(0, 5).map((t) => (
                  <div className={css.item} key={t.field.id}>
                    <span>
                      {t.field.group} · {t.field.schema.label}:{" "}
                      {valueLabel(value(t.field), t.field.schema)}
                      {t.shared.length > 0 && (
                        <small className="block">
                          Cần mở quyền chỉnh cả hai TX cho thông số dùng chung.
                        </small>
                      )}
                    </span>
                    <button
                      type="button"
                      aria-label={`Dùng làm đích ${t.field.group} ${t.field.schema.label}: ${valueLabel(t.value, t.field.schema)}${t.shared.length ? " và cấp quyền chỉnh cả hai TX" : ""}`}
                      onClick={() => update(t.changes)}
                    >
                      {t.shared.length
                        ? "Mở quyền hai TX và dùng đích"
                        : "Dùng đích"}{" "}
                      {valueLabel(t.value, t.field.schema)}
                    </button>
                  </div>
                ))}
              </div>
            )}
            {(!g.combined || moduleId !== "dvor-1150") && (
              <h3>
                {g.combined ? "Kiểm tra cấu hình bổ sung" : "Điều kiện đạt"}
              </h3>
            )}
            {criteria
              .filter(
                (f) =>
                  !g.combined || f.id === "successCriteria.configurationValues",
              )
              .map(control)}
            {g.combined && moduleId === "dme-1119a" && (
              <details>
                <summary>
                  Điều kiện DME · chỉ giá trị cấu hình bắt buộc quyết định phần
                  này
                </summary>
                {criteria.map(control)}
              </details>
            )}
            {diagField && (
              <details>
                <summary>Quyền chỉnh sửa và mục tiêu thao tác</summary>
                {fields
                  .filter(
                    (f) =>
                      f.sectionId === "permissions" || f.id === "taskTargets",
                  )
                  .map((f) => {
                    if (f.id === "editPolicy.mode")
                      return (
                        <label key={f.id}>
                          Quyền chỉnh thông số
                          <select
                            value={String(value(f))}
                            onChange={(e) =>
                              update({
                                [f.id]: e.target.value,
                                ...(e.target.value === "open"
                                  ? { studentEditableFieldIds: [] }
                                  : {}),
                              })
                            }
                          >
                            <option value="restricted">
                              Chỉ thông số đã chọn
                            </option>
                            <option value="open">
                              Tất cả thông số cho phép
                            </option>
                          </select>
                        </label>
                      );
                    if (
                      f.id === "studentEditableFieldIds" &&
                      value(fields.find((x) => x.id === "editPolicy.mode")!) ===
                        "open"
                    )
                      return null;
                    if (f.id === "taskTargets" && moduleId === "dme-1119a")
                      return (
                        <div key={f.id}>
                          <p>
                            Mục tiêu chỉ để tham khảo. Dùng điều kiện cấu hình
                            để chấm giá trị đã áp dụng.
                          </p>
                          {control(f)}
                        </div>
                      );
                    return control(f);
                  })}
              </details>
            )}
          </>
        )}
        {step === 3 && review && (
          <>
            <h3>{review.definition.name}</h3>
            <p>{review.definition.description}</p>
            <h3>Phiếu chấm · {g.combined ? "PMDT + phần cứng" : "Chỉ PMDT"}</h3>
            {diag && (
              <ul className="list-disc pl-5 space-y-1">
                {diag.pmdtCheckpoints.map((c) => (
                  <li key={c.id}>{c.label}</li>
                ))}
                {diag.requiredActionControlIds.map((a) => (
                  <li key={a}>{readable(a)}</li>
                ))}
                {diag.expectedHardware.map((t, i) => (
                  <li key={i}>
                    Phần cứng: {String(t.blockId)} ·{" "}
                    {String(
                      t.assemblyId ??
                        t.diagramHotspotId ??
                        t.diagramOccurrenceId,
                    )}
                  </li>
                ))}
              </ul>
            )}
            {!g.combined && (
              <ul className="list-disc pl-5 space-y-1">
                {criteria
                  .filter((f) => value(f) === true)
                  .map((f) => (
                    <li key={f.id}>{f.schema.label}</li>
                  ))}
              </ul>
            )}
            {g.combined && (
              <p>
                Chấm đúng vị trí phần cứng, không yêu cầu khôi phục hoàn toàn.
                Các giá trị cấu hình bắt buộc vẫn được kiểm tra.
              </p>
            )}
            {moduleId === "dvor-220" && (
              <p className={css.hint}>Chấm theo giới hạn và các kênh của đề. Sau khi xử lý, đưa cả hai Monitor về Auto và chờ số đo ổn định.</p>
            )}
            <h3>Kiểm tra trạng thái ban đầu</h3>
            {review.preview.checks.map((c, i) => (
              <div key={i} className={css.check}>
                <span>
                  {c.label}
                  {c.id.startsWith("configuration-value") && (
                    <small className="block">{c.detail}</small>
                  )}
                </span>
                <strong
                  data-pass={reference.includes(c.id) ? undefined : c.passed}
                >
                  {reference.includes(c.id)
                    ? "Tham khảo"
                    : c.passed
                      ? "Đã đạt"
                      : "Chưa đạt"}
                </strong>
              </div>
            ))}
            {review.preview.notes
              .filter(
                (n) => !n.startsWith("Chỉ ") && !n.startsWith("Không tạo"),
              )
              .map((n) => (
                <p className={css.hint} key={n}>
                  {n}
                </p>
              ))}
            <p className={css.hint}>
              Chỉ xem trước trạng thái đầu, chưa chạy thử lời giải. Lưu không tự
              cập nhật Ôn tập hoặc Kiểm tra.
            </p>
          </>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      <footer>
        <span>
          Bước {step + 1} / {steps.length}
        </span>
        {step > 0 && (
          <Button disabled={busy} onClick={() => navigate(step - 1)}>
            Quay lại
          </Button>
        )}
        {step < 3 ? (
          <Button variant="primary" onClick={() => navigate(step + 1)}>
            Tiếp tục
          </Button>
        ) : (
          <Button variant="primary" disabled={busy} onClick={save}>
            {busy ? "Đang lưu…" : source ? "Lưu thay đổi" : "Lưu kịch bản"}
          </Button>
        )}
      </footer>
    </>
  );
}
function Inputs({
  fields,
  g,
  control,
}: {
  fields: AuthoringField[];
  g: Guide;
  control: (f: AuthoringField) => React.ReactNode;
}) {
  const [q, search] = useState("");
  const [limit, more] = useState(10);
  const primary = fields.filter(
    (f) =>
      g.different(f) || f.id === "runtime.faults" || f.id === "faultInjections",
  );
  const list = q.trim()
    ? fields.filter((f) =>
        `${f.group} ${f.schema.label} ${f.id} ${g.moduleId === "dvor-220" ? dvor220SearchTerms(f) : ""}`
          .toLowerCase()
          .includes(q.trim().toLowerCase()),
      )
    : [...primary, ...fields.filter((f) => !primary.includes(f))];
  return (
    <>
      <h3>Sự cố và thông số ban đầu</h3>
      {g.moduleId === "dme-1119a" && (
        <p className={css.hint}>{g.combined
          ? "Monitor Offset tạo sai lệch trên đường đo, không sửa giá trị hiệu chuẩn của trạm."
          : "Monitor Offset đặt giá trị hiệu chuẩn ban đầu. Nhớ cấp quyền chỉnh thông số cần khôi phục."}</p>
      )}
      <p className={css.hint}>
        {primary.length
          ? `Ưu tiên ${primary.length} mục liên quan đến tình huống. Kiểm tra đúng TX, MON và đơn vị trước khi đổi.`
          : "Tìm thông số cần thay đổi hoặc chọn mẫu ở bước Đề bài."}
      </p>
      <label>
        Tìm thông số
        <input
          type="search"
          value={q}
          placeholder="Tên thông số, TX1, Monitor…"
          onChange={(e) => {
            search(e.target.value);
            more(10);
          }}
        />
      </label>
      {!list.length && <p>Không tìm thấy thông số.</p>}
      <div className={css.grid}>{list.slice(0, limit).map(control)}</div>
      {list.length > limit && (
        <Button onClick={() => more(limit + 20)}>
          Xem thêm thông số ({list.length - limit})
        </Button>
      )}
    </>
  );
}
