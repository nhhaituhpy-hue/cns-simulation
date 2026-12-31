import { presentPmdtResult } from "@/lib/exams/result-presentation";
import { gradeActions } from "@/lib/grading";
import { isScenarioParametersModuleId, parseScenarioParameters, type ScenarioParametersModuleId } from "@/lib/scenario-parameters";
import { evaluateScenarioExamResult } from "@/lib/scenario-exams/evaluation";
import { presentExamHardwareEvidence, selexReferenceCriterionIds } from "@/lib/scenario-exams/hardware-presentation";
import { isJournalModule, isRecord, sanitizeScenarioExamPayload } from "@/lib/scenario-exams/results";
import type { ScenarioExamReviewSubject, ScenarioExamTechnicalSummary } from "@/lib/scenario-exams/types";
import type { RecordedAction } from "@/lib/types";
import type { ManualCitation, ScenarioRubric } from "../scenario-blueprint/types";
import { assessAttemptSteps, type AttemptStepAssessment } from "./step-assessment";

export interface AttemptFeedbackReference {
  documentName: string;
  segmentLabel: string;
  sha256: string;
}

export interface AttemptFeedbackReport {
  moduleId: ScenarioParametersModuleId;
  scenarioId: string;
  scenarioName: string;
  status: "SOLVED" | "IN_PROGRESS" | "UNVERIFIED";
  solved: boolean | null;
  sourceMode: "ai-assisted" | "deterministic-only";
  summary: string;
  whatToAchieve: string[];
  correctActions: string[];
  redundantOrWrongAdjustments: string[];
  nextSteps: string[];
  suggestedExaminerComment: string;
  references: AttemptFeedbackReference[];
  score?: number;
  checks?: ScenarioExamTechnicalSummary["checks"];
  stepAssessment?: AttemptStepAssessment;
  citations?: ManualCitation[];
  explanations?: AttemptFeedbackExplanation[];
  notice: string;
}

export interface AttemptFeedbackExplanation {
  id: string;
  stepId: string;
  text: string;
  evidenceIds: string[];
  citationIds: string[];
}

function uniqueStrings(items: string[], max = 16): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of items) {
    const cleaned = raw.replace(/\s+/g, " ").trim();
    if (!cleaned || seen.has(cleaned)) continue;
    seen.add(cleaned);
    result.push(cleaned.slice(0, 500));
    if (result.length >= max) break;
  }
  return result;
}

export function analyzeAttemptEvidence(
  moduleId: ScenarioParametersModuleId,
  definitionValue: unknown,
  rawPayload: Record<string, unknown> | null,
  rubric?: ScenarioRubric | null,
  frozenSummary?: ScenarioExamTechnicalSummary,
): AttemptFeedbackReport {
  if (!isScenarioParametersModuleId(moduleId)) {
    throw new Error("INVALID_INPUT");
  }
  const definition = parseScenarioParameters(moduleId, definitionValue);
  if (!definition) {
    throw new Error("INVALID_DEFINITION");
  }
  const payload = rawPayload && isRecord(rawPayload)
    ? (sanitizeScenarioExamPayload(rawPayload) as Record<string, unknown>)
    : null;
  const technical = (isJournalModule(moduleId) || moduleId === "dme-320") && frozenSummary
    ? frozenSummary : evaluateScenarioExamResult(moduleId, definition, payload);
  const stepAssessment = !isJournalModule(moduleId) && rubric ? assessAttemptSteps(moduleId, definition, payload, rubric, technical) : undefined;

  const whatToAchieve: string[] = [];
  const correctActions: string[] = [];
  const redundantOrWrongAdjustments: string[] = [];
  const nextSteps: string[] = [];

  const referenceIds = selexReferenceCriterionIds(moduleId, definition);
  const requiredChecks = technical.checks.filter(check => !referenceIds.includes(check.id));
  for (const check of requiredChecks) {
    const detail = check.detail ? ` (${check.detail})` : "";
    if (check.passed) {
      whatToAchieve.push(`[Đã đạt] ${check.label}${detail}`);
      correctActions.push(`Đạt tiêu chí kỹ thuật: ${check.label}${detail}.`);
    } else {
      whatToAchieve.push(`[Cần đạt] ${check.label}${detail}`);
      nextSteps.push(`Hoàn thành tiêu chí "${check.label}"${detail}.`);
    }
  }

  for (const blocker of technical.blockers) {
    whatToAchieve.push(`[Điều kiện cần xử lý] ${blocker}`);
    nextSteps.push(blocker);
  }

  if (payload) {
    if (moduleId === "dvor-1150" || moduleId === "dvor-1150a" || moduleId === "dme-1119a") {
      const pmdt = presentPmdtResult({ ...payload, events: payload.attemptEvents ?? payload.events });
      for (const action of pmdt?.actionHistory ?? []) {
        if (action.actor !== "student") continue;
        // Acceptance proves execution only; correctness requires the frozen rubric.
        if (!action.accepted) {
          redundantOrWrongAdjustments.push(
            `Thao tác bị từ chối hoặc ngoài phạm vi cho phép: ${action.label}${action.reason ? ` (${action.reason})` : ""}.`,
          );
        }
      }
      const checkpoint = isRecord(payload.checkpoint) ? payload.checkpoint : {};
      if (checkpoint.configDirty === true) {
        redundantOrWrongAdjustments.push(
          "Đang có thông số thay đổi trên bản nháp nhưng chưa nhấn F7 (Apply) để áp dụng xuống thiết bị.",
        );
        nextSteps.push("Nhấn F7 (Apply) sau khi chỉnh thông số để cập nhật trạng thái thiết bị.");
      }
      if (checkpoint.needBackup === true) {
        redundantOrWrongAdjustments.push(
          "Đã áp dụng cấu hình nhưng chưa thực hiện Backup cấu hình theo yêu cầu vận hành.",
        );
      }
    } else if (moduleId === "dvor-220") {
      const device = isRecord(payload.device) ? payload.device : {};
      const config = isRecord(device.configuration) ? device.configuration : {};
      if (config.draftDirty === true) {
        redundantOrWrongAdjustments.push("Đang có thông số chỉnh trên màn hình Setup nhưng chưa nhấn Apply.");
        nextSteps.push("Nhấn Apply trên màn hình Setup để áp dụng thông số đã chỉnh.");
      }
    } else if (moduleId === "dme-320") {
      const sim = isRecord(payload.simulation) ? payload.simulation : {};
      const config = isRecord(sim.config) ? sim.config : {};
      if (config.draftDirty === true) {
        redundantOrWrongAdjustments.push("Đang có thông số chỉnh trên màn hình Setup nhưng chưa nhấn Apply.");
        nextSteps.push("Nhấn Apply trên màn hình Setup để áp dụng thông số đã chỉnh.");
      }
    } else if (moduleId === "ads-b" && "expectedActions" in definition && !stepAssessment) {
      const submittedActions = Array.isArray(payload.selectedActions)
        ? payload.selectedActions.filter((entry): entry is RecordedAction =>
            isRecord(entry) && typeof entry.kind === "string" && typeof entry.menuId === "string" && typeof entry.input === "string")
        : [];
      const graded = gradeActions(definition.expectedActions, submittedActions);
      for (const step of graded.steps) {
        if (step.status === "correct" && step.submitted) {
          correctActions.push(`Bước ${step.stepNumber}: nhập đúng "${step.submitted.input}" tại menu ${step.submitted.menuId} (${step.submitted.menuTitle || "Terminal"}).`);
        } else if (step.status === "missing" && step.expected) {
          whatToAchieve.push(`[Cần thực hiện trên Terminal] Menu ${step.expected.menuId} (${step.expected.menuTitle || "Terminal"}): thực hiện bước cấu hình.`);
          nextSteps.push(`Tại menu ${step.expected.menuId} (${step.expected.menuTitle || "Terminal"}), kiểm tra và thực hiện bước cấu hình còn thiếu.`);
        } else if (step.status === "incorrect" && step.submitted && step.expected) {
          redundantOrWrongAdjustments.push(
            `Điều chỉnh sai hoặc thao tác thừa ở bước ${step.stepNumber}: đã nhập "${step.submitted.input}" tại menu ${step.submitted.menuId} (cần thao tác đúng tại menu ${step.expected.menuId} · ${step.expected.menuTitle || "Terminal"}).`,
          );
          whatToAchieve.push(`[Cần điều chỉnh lại] Menu ${step.expected.menuId} (${step.expected.menuTitle || "Terminal"}): kiểm tra lại giá trị đã nhập.`);
        } else if (step.status === "redundant" && step.submitted) {
          redundantOrWrongAdjustments.push(
            `Thao tác làm thừa tại menu ${step.submitted.menuId} (${step.submitted.menuTitle || "Terminal"}): đã chọn/nhập "${step.submitted.input}" không nằm trong quy trình xử lý sự cố.`,
          );
        }
      }
    }

    const fakeSubject: ScenarioExamReviewSubject = {
      subjectId: "practice",
      itemId: "practice",
      moduleId,
      status: "submitted",
      scenarioName: definition.name,
      revision: 1,
      startedAt: null,
      submittedAt: null,
      examinerScore: null,
      examinerComment: "",
      reviewedByName: null,
      reviewedAt: null,
      definition,
      result: {
        version: 1,
        sessionItemId: "practice",
        moduleId,
        scenarioId: definition.id,
        revision: 1,
        capturedAt: new Date().toISOString(),
        payload,
      },
      resultInvalid: false,
      technicalSummary: technical,
    };
    const hardware = presentExamHardwareEvidence(fakeSubject);
    if (hardware && hardware.hasReference) {
      if (hardware.softwareOnly) {
        if (hardware.selected.length > 0) {
          redundantOrWrongAdjustments.push(
            `Kịch bản này chỉ xử lý bằng hiệu chỉnh phần mềm nhưng đã chọn thay thế khối/card: ${hardware.selected.map(x => `${x.label} (${x.position})`).join(", ")}.`,
          );
        } else if (hardware.dispositionConfirmed) {
          correctActions.push("Đã xác nhận đúng phương án chỉ hiệu chỉnh phần mềm, không thay thế phần cứng.");
        }
      } else {
        for (const item of hardware.selected) {
          if (item.matchesReference) {
            correctActions.push(`Xác định đúng khối/card phần cứng bị lỗi: ${item.label} (${item.position}).`);
          } else {
            redundantOrWrongAdjustments.push(`Chọn thừa hoặc sai khối/card phần cứng: ${item.label} (${item.position}).`);
          }
        }
        const selectedKeys = new Set(hardware.selected.map(x => x.key));
        const missingHardware = hardware.expected.filter(x => !selectedKeys.has(x.key));
        if (missingHardware.length > 0) {
          whatToAchieve.push(
            `[Cần xác định phần cứng] Kiểm tra và khoanh vùng đúng khối/card gây sự cố (${missingHardware.map(x => `${x.position}`).join(", ")}).`,
          );
        }
      }
    }
  }

  if (!whatToAchieve.length) {
    whatToAchieve.push("Hoàn thành tất cả các tiêu chí kỹ thuật của kịch bản để đạt trạng thái SOLVED.");
  }

  for (const step of stepAssessment?.steps ?? []) {
    whatToAchieve.push(`[Quy trình: ${step.status}] ${step.label}`);
    if (step.status === "correct") correctActions.push(`Bước đã xác minh: ${step.label}.`);
    else if (step.status === "missing") nextSteps.push(`Bước chưa ghi nhận trong nhật ký đầy đủ: ${step.label}.`);
    else if (step.status === "incorrect") nextSteps.push(`Bước chưa khớp rubric: ${step.label}.`);
    else nextSteps.push(step.resultEvidenceIds?.length
      ? `Trạng thái cuối đã khớp nhưng chưa chứng minh thao tác hoặc thứ tự thực hiện bước: ${step.label}.`
      : `Chưa đủ bằng chứng để xác minh bước: ${step.label}.`);
  }
  for (const change of stepAssessment?.unrelatedParameterChanges ?? []) {
    redundantOrWrongAdjustments.push(`${change.label}: ${String(change.before)} → ${String(change.after)}. ${change.reason}`);
  }
  const technicalSummary = technical.solved
    ? redundantOrWrongAdjustments.length > 0
      ? `Bài làm đã đạt trạng thái SOLVED cho kịch bản "${definition.name}", tuy nhiên vẫn còn ${redundantOrWrongAdjustments.length} thao tác thừa hoặc lưu ý cần rút kinh nghiệm.`
      : `Bài làm đã hoàn thành chính xác các tiêu chí để SOLVE kịch bản "${definition.name}".`
    : `Bài làm kịch bản "${definition.name}" hiện ở trạng thái ${technical.status === "IN_PROGRESS" ? "ĐANG THỰC HIỆN (chưa SOLVED)" : "CHƯA ĐỦ DỮ LIỆU"}. Đã đạt ${requiredChecks.filter(c => c.passed).length}/${requiredChecks.length} tiêu chí kỹ thuật.`;

  const summary = stepAssessment
    ? `Đã xác minh ${stepAssessment.correct}/${stepAssessment.totalRequiredSteps} bước bắt buộc theo rubric. ${technicalSummary}`
    : technicalSummary;
  const suggestedExaminerComment = [
    summary,
    correctActions.length ? `Điểm làm đúng: ${correctActions.slice(0, 3).join(" ")}` : "",
    redundantOrWrongAdjustments.length ? `Thao tác thừa / điều chỉnh sai: ${redundantOrWrongAdjustments.slice(0, 3).join(" ")}` : "",
    nextSteps.length ? `Nội dung cần đối chiếu: ${nextSteps.slice(0, 3).join(" ")}` : "",
  ].filter(Boolean).join(" ").slice(0, 2000);

  return {
    moduleId,
    scenarioId: definition.id,
    scenarioName: definition.name,
    ...(isJournalModule(moduleId) ? { score: technical.score, checks: technical.checks } : {}),
    status: technical.status,
    solved: technical.solved,
    sourceMode: "deterministic-only",
    summary,
    whatToAchieve: uniqueStrings(whatToAchieve),
    correctActions: uniqueStrings(correctActions),
    redundantOrWrongAdjustments: uniqueStrings(redundantOrWrongAdjustments),
    nextSteps: uniqueStrings(nextSteps),
    suggestedExaminerComment,
    references: [],
    ...(stepAssessment ? { stepAssessment, citations: structuredClone(rubric!.citations) } : {}),
    notice: "Nhận xét mang tính hỗ trợ học tập và tham khảo cho giám khảo; không tự động thay đổi điểm thi chính thức.",
  };
}

export function analyzeLegacyPmdtEvidence(
  moduleCode: "vor" | "dme", definition: unknown, payload: Record<string, unknown> | null,
): AttemptFeedbackReport {
  // Legacy checkpoint visits are not a versioned recovery rubric or a
  // native technical solve. Preserve that distinction rather than adapt
  // the row onto today's default simulator configuration.
  if (!isRecord(definition) || typeof definition.id !== "string" || typeof definition.title !== "string") throw new Error("INVALID_LEGACY_SNAPSHOT");
  const evidence = presentPmdtResult(payload);
  const summary = "Bài làm legacy đã được lưu. Chưa có rubric quy trình có phiên bản hoặc đủ dữ liệu native để xác minh SOLVED.";
  return {
    moduleId: moduleCode === "vor" ? "dvor-1150a" : "dme-1119a", scenarioId: definition.id,
    scenarioName: definition.title, status: "UNVERIFIED", solved: null, sourceMode: "deterministic-only", summary,
    whatToAchieve: typeof definition.prompt === "string" ? [definition.prompt.slice(0, 2000)] : [],
    correctActions: [],
    redundantOrWrongAdjustments: (evidence?.actionHistory ?? []).filter(action => action.actor === "student" && !action.accepted)
      .slice(0, 16).map(action => `Thao tác bị từ chối: ${action.label.slice(0, 500)}`),
    nextSteps: ["Giám khảo đối chiếu nhật ký và câu trả lời với kịch bản đã đóng băng; không suy số bước đúng từ lượt mở màn hình."],
    suggestedExaminerComment: summary, references: [],
    notice: "Phân tích tất định từ hồ sơ legacy; không tự động thay đổi điểm thi chính thức.",
  };
}
