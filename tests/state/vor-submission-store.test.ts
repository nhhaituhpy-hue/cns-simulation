import { describe, expect, it } from "vitest";
import {
  deserializeVorSubmissions,
  mapRowToVorSubmission,
  serializeVorSubmissions,
} from "@/lib/vor-submission-storage";
import type { VorSubmission } from "@/lib/vor-types";
import { createVorSubmissionStore } from "@/stores/vor-submission-store";

const fixedSubmission: VorSubmission = {
  id: "submission-1",
  scenarioId: "scenario-1",
  userId: "student-user",
  studentName: "Nguyễn Văn A",
  workUnit: "Đội TSS",
  status: "submitted",
  startedAt: "2026-07-16T10:00:00.000Z",
  submittedAt: "2026-07-16T10:10:00.000Z",
  events: [
    {
      id: "event-1",
      sequence: 1,
      screenId: "tx-data",
      viewId: "tx-data-main",
      menuPath: ["Transmitters", "Data", "Transmitter Data"],
      title: "Transmitter Data",
      visitedAt: "2026-07-16T10:02:00.000Z",
      annotation: "Công suất Tx #1 bằng 0.",
    },
  ],
  actionHistory: [{
    id: "action-1",
    sequence: 1,
    occurredAt: "2026-07-16T10:01:00.000Z",
    actor: "student",
    kind: "control",
    controlId: "local-on",
    menuPath: ["Sidebar", "Local"],
    label: "Local Mode",
    input: { enabled: true },
    accepted: true,
    before: { local: false },
    after: { local: true },
  }],
  resolution: {
    active: true,
    solved: false,
    startedAt: "2026-07-16T10:00:00.000Z",
    finalChecks: [{ id: "monitor", label: "Integral Monitor", passed: false, detail: "Alarm active" }],
    blockers: ["Monitor bypass remains active."],
  },
  answer: {
    suspectedFault: "Khối khuếch đại công suất Tx #1",
    reasoning: "PMDT hiển thị công suất bằng 0.",
    remediation: "Kiểm tra nguồn và PA Tx #1.",
  },
};

describe("VOR submission persistence", () => {
  it("round-trips local data and maps database JSONB fields", () => {
    expect(deserializeVorSubmissions(serializeVorSubmissions([fixedSubmission]))).toEqual([fixedSubmission]);
    expect(mapRowToVorSubmission({
      id: fixedSubmission.id,
      scenario_id: fixedSubmission.scenarioId,
      user_id: fixedSubmission.userId,
      student_name: fixedSubmission.studentName,
      work_unit: fixedSubmission.workUnit,
      status: fixedSubmission.status,
      started_at: fixedSubmission.startedAt,
      submitted_at: fixedSubmission.submittedAt,
      reviewed_at: null,
      events: fixedSubmission.events,
      action_history: fixedSubmission.actionHistory,
      resolution: fixedSubmission.resolution,
      answer: fixedSubmission.answer,
      score: null,
      examiner_comment: null,
    })).toEqual(fixedSubmission);
  });

  it("creates and reviews a submission with an examiner score", async () => {
    const store = createVorSubmissionStore({
      storage: window.localStorage,
      request: null,
      generateId: () => "submission-generated",
      now: () => new Date("2026-07-16T11:00:00.000Z"),
    });
    await store.getState().hydrate();
    const created = await store.getState().createSubmission({
      ...fixedSubmission,
      id: undefined,
    } as Omit<VorSubmission, "id">);
    expect(created.id).toBe("submission-generated");

    const reviewed = await store.getState().reviewSubmission(created.id, 85, "Quy trình hợp lý.");
    expect(reviewed).toMatchObject({
      status: "reviewed",
      score: 85,
      examinerComment: "Quy trình hợp lý.",
      reviewedAt: "2026-07-16T11:00:00.000Z",
    });
  });
});

it("keeps TX Integral Monitor Data distinct in saved visit history", () => {
  const submission = structuredClone(fixedSubmission);
  Object.assign(submission.events[0]!, {
    screenId: "tx-config", viewId: "tx-config-integral",
    menuPath: ["Transmitters", "Configuration", "Integral Monitor Data"], title: "Integral Monitor Data",
  });
  expect(deserializeVorSubmissions(serializeVorSubmissions([submission]))).toEqual([submission]);
});
