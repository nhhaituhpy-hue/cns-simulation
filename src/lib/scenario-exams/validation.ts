import {
  isScenarioParametersModuleId,
  SCENARIO_PARAMETERS_MODULES,
  type ScenarioParametersModuleId,
} from "@/lib/scenario-parameters";
import type { IssueScenarioExamCodeInput, ScenarioExamInput, ScenarioExamReviewInput } from "./types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export class ScenarioExamValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ScenarioExamValidationError";
  }
}

function record(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new ScenarioExamValidationError("Dữ liệu kỳ thi không hợp lệ.");
  }
  return value as Record<string, unknown>;
}

function text(value: unknown, label: string, min: number, max: number): string {
  if (typeof value !== "string") {
    throw new ScenarioExamValidationError(`${label} phải là chuỗi.`);
  }
  const normalized = value.trim();
  if (normalized.length < min || normalized.length > max) {
    throw new ScenarioExamValidationError(`${label} phải dài từ ${min} đến ${max} ký tự.`);
  }
  return normalized;
}

function uuid(value: unknown, label: string): string {
  if (typeof value !== "string" || !UUID.test(value.trim())) {
    throw new ScenarioExamValidationError(`${label} không hợp lệ.`);
  }
  return value.trim();
}

export function validateScenarioExamUuid(value: unknown, label: string): string {
  return uuid(value, label);
}

function optionalDate(value: unknown, label: string): string | null {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string" || Number.isNaN(Date.parse(value))) {
    throw new ScenarioExamValidationError(`${label} không hợp lệ.`);
  }
  return new Date(value).toISOString();
}

export function validateScenarioExamInput(value: unknown): ScenarioExamInput {
  const input = record(value);
  const name = text(input.name, "Tên kỳ thi", 3, 200);
  const description = input.description === undefined
    ? ""
    : text(input.description, "Mô tả kỳ thi", 0, 2000);
  const opensAt = optionalDate(input.opensAt, "Thời điểm mở kỳ thi");
  const closesAt = optionalDate(input.closesAt, "Thời điểm đóng kỳ thi");
  const durationMinutes = input.durationMinutes;
  if (
    typeof durationMinutes !== "number" ||
    !Number.isInteger(durationMinutes) ||
    durationMinutes < 1 ||
    durationMinutes > 1440
  ) {
    throw new ScenarioExamValidationError("Thời lượng phải là số nguyên từ 1 đến 1440 phút.");
  }
  if (opensAt && closesAt && new Date(closesAt).getTime() <= new Date(opensAt).getTime()) {
    throw new ScenarioExamValidationError("Thời điểm đóng phải sau thời điểm mở.");
  }
  return {
    ...(input.id === undefined ? {} : { id: uuid(input.id, "Mã kỳ thi") }),
    name,
    description,
    opensAt,
    closesAt,
    durationMinutes,
  };
}

export function validateIssueScenarioExamCodeInput(
  value: unknown,
): IssueScenarioExamCodeInput {
  const input = record(value);
  const examId = uuid(input.examId, "Mã kỳ thi");
  const candidateName = text(input.candidateName, "Tên thí sinh", 2, 160);
  const candidateUnit = text(input.candidateUnit, "Đơn vị", 2, 200);
  if (!Array.isArray(input.moduleIds) || input.moduleIds.length < 1 || input.moduleIds.length > SCENARIO_PARAMETERS_MODULES.length) {
    throw new ScenarioExamValidationError(`Phải chọn từ 1 đến ${SCENARIO_PARAMETERS_MODULES.length} môn thi.`);
  }
  const moduleIds = input.moduleIds.map((value): ScenarioParametersModuleId => {
    if (typeof value !== "string" || !isScenarioParametersModuleId(value)) {
      throw new ScenarioExamValidationError("Môn thi chưa được hỗ trợ.");
    }
    return value;
  });
  if (new Set(moduleIds).size !== moduleIds.length) {
    throw new ScenarioExamValidationError("Không được chọn trùng môn thi.");
  }
  return { examId, candidateName, candidateUnit, moduleIds };
}

export function validateScenarioExamStatus(value: unknown): "open" | "locked" | "closed" {
  if (value !== "open" && value !== "locked" && value !== "closed") {
    throw new ScenarioExamValidationError("Trạng thái kỳ thi không hợp lệ.");
  }
  return value;
}

export function validateScenarioExamReviewInput(value: unknown): ScenarioExamReviewInput {
  const input = record(value);
  if (typeof input.score !== "number" || !Number.isFinite(input.score) || input.score < 0 || input.score > 100) {
    throw new ScenarioExamValidationError("Điểm giám khảo phải nằm trong khoảng 0–100.");
  }
  if (Math.abs(input.score * 100 - Math.round(input.score * 100)) > 0.000001) {
    throw new ScenarioExamValidationError("Điểm chỉ có tối đa hai chữ số thập phân.");
  }
  return { examId: uuid(input.examId, "Mã kỳ thi"), codeId: uuid(input.codeId, "Mã thí sinh"),
    itemId: uuid(input.itemId, "Mã bài làm"), score: input.score,
    comment: text(input.comment ?? "", "Nhận xét", 0, 4000) };
}
