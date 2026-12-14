import type {
  AuthoringField,
  JsonValue,
} from "@/lib/ai/scenario-authoring/types";
import {
  blankDiagnosis,
  diagnosis,
  readable,
  targetId,
  type Guide,
  type Diagnosis,
} from "./guided-model";
import { AiAuthoringField as Field } from "./ai-authoring-field";
import css from "./guided.module.css";

function Picker({
  label,
  choices,
  add,
  selected,
  remove,
  kind,
}: {
  label: string;
  choices: { value: string; label: string }[];
  add: (id: string) => void;
  selected: { value: string; label: string }[];
  remove: (index: number) => void;
  kind: string;
}) {
  return (
    <div className={css.control}>
      <label>
        {label}
        <select
          value=""
          onChange={(e) => {
            if (e.target.value) add(e.target.value);
          }}
        >
          <option value="">Chọn từ danh sách…</option>
          {choices
            .filter((x) => !selected.some((y) => y.value === x.value))
            .map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
        </select>
      </label>
      {selected.map((o, i) => (
        <div className={css.item} key={o.value}>
          <span>{o.label}</span>
          <button
            type="button"
            aria-label={`Bỏ ${kind} ${i + 1}`}
            onClick={() => remove(i)}
          >
            Bỏ
          </button>
        </div>
      ))}
    </div>
  );
}
export function DiagnosisEditor({
  g,
  field,
  change,
}: {
  g: Guide;
  field: AuthoringField;
  change: (next: Diagnosis | null) => void;
}) {
  const d = diagnosis(g);
  const props = field.schema.properties!;
  const hardware = props.expectedHardware.variants!;
  const views = props.pmdtCheckpoints.item!.properties!.viewId.options!.filter(
    (v) => v.value !== "home",
  );
  const actions = props.requiredActionControlIds.item!.options!.filter((o) =>
    [
      "config-apply",
      "tx-transfer-tx1",
      "tx-transfer-tx2",
      "tx-command-transfer",
      "diagnostics-run-full",
      "diagnostics-run-on-air",
    ].includes(o.value),
  );
  return (
    <>
      <h3>{g.combined ? "PMDT và phần cứng" : "Xác nhận thao tác PMDT"}</h3>
      {!g.combined && (
        <label className={css.toggle}>
          <input
            type="checkbox"
            checked={!!d}
            onChange={(e) =>
              change(e.target.checked ? blankDiagnosis(false) : null)
            }
          />
          Yêu cầu kiểm tra màn hình cụ thể
        </label>
      )}
      {d && (
        <>
          <p className={css.hint}>
            {g.combined
              ? "Chấm theo màn hình đã mở, thao tác bắt buộc và đúng vị trí phần cứng. Không yêu cầu khôi phục hoàn toàn khi phải thay khối."
              : "Chọn các màn hình cần mở và thao tác cần ghi nhận. Không yêu cầu xác nhận phần cứng."}
          </p>
          <div className={css.pickers}>
            <Picker
              label="Thêm màn hình PMDT"
              kind="màn hình"
              choices={views.map((x) => ({ ...x, label: readable(x.value) }))}
              selected={d.pmdtCheckpoints.map((x) => ({
                value: x.viewId,
                label: x.label,
              }))}
              add={(viewId) =>
                change({
                  ...d,
                  pmdtCheckpoints: [
                    ...d.pmdtCheckpoints,
                    { id: `view-${viewId}`, viewId, label: readable(viewId) },
                  ],
                })
              }
              remove={(i) =>
                change({
                  ...d,
                  pmdtCheckpoints: d.pmdtCheckpoints.filter((_, j) => i !== j),
                })
              }
            />
            <Picker
              label="Thêm thao tác bắt buộc"
              kind="thao tác"
              choices={actions
                .filter(
                  (o) => g.combined || !o.value.startsWith("diagnostics-run-"),
                )
                .map((o) => ({ ...o, label: readable(o.value) }))}
              selected={d.requiredActionControlIds.map((v) => ({
                value: v,
                label: readable(v),
              }))}
              add={(id) =>
                change({
                  ...d,
                  requiredActionControlIds: [
                    ...d.requiredActionControlIds.filter(
                      (x) =>
                        !id.startsWith("diagnostics-run-") ||
                        !x.startsWith("diagnostics-run-"),
                    ),
                    id,
                  ],
                  diagnosticRun:
                    id === "diagnostics-run-full"
                      ? "full"
                      : id === "diagnostics-run-on-air"
                        ? "on-air"
                        : d.diagnosticRun,
                })
              }
              remove={(i) =>
                change({
                  ...d,
                  requiredActionControlIds: d.requiredActionControlIds.filter(
                    (_, j) => i !== j,
                  ),
                  diagnosticRun: d.requiredActionControlIds[i].startsWith(
                    "diagnostics-run-",
                  )
                    ? "not-required"
                    : d.diagnosticRun,
                })
              }
            />
            {g.combined && (
              <Picker
                label="Thêm phần cứng"
                kind="phần cứng"
                choices={hardware}
                selected={d.expectedHardware.map((t) => ({
                  value: targetId(t),
                  label: `${hardware.find((o) => o.value === targetId(t))?.label ?? t.blockId}`,
                }))}
                add={(id) => {
                  const target = hardware.find((o) => o.value === id)!;
                  change({
                    ...d,
                    expectedHardware: [
                      ...d.expectedHardware,
                      structuredClone(target.initial) as Record<
                        string,
                        JsonValue
                      >,
                    ],
                  });
                }}
                remove={(i) =>
                  change({
                    ...d,
                    expectedHardware: d.expectedHardware.filter(
                      (_, j) => i !== j,
                    ),
                  })
                }
              />
            )}
          </div>
          <details>
            <summary>Ghi chú chẩn đoán và tài liệu</summary>
            {g.moduleId === "dme-1119a" && (
              <p className={css.hint}>Phần này dành cho giám khảo. Diagnostics trên PMDT suy ra kết quả từ thiết bị, không hiển thị đáp án đã nhập.</p>
            )}
            {(
              [
                "diagnosticSubsystem",
                "diagnosticResult",
                "faultSummary",
                "manualReferences",
              ] as const
            ).map((k) => (
              <Field
                key={k}
                schema={props[k]}
                value={d[k]}
                onChange={(v) => change({ ...d, [k]: v })}
              />
            ))}
          </details>
        </>
      )}
    </>
  );
}
