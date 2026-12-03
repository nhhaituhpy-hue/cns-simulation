import "server-only";

import { tryLockFeedbackProviderForDeletion } from "@/lib/ai/feedback/jobs";
import { withDatabaseTransaction } from "@/lib/db";
import { ScenarioExamValidationError } from "./validation";

/** Purge one code-based exam and its dependent data, never the shared scenario library. */
export async function deleteScenarioExam(examId: string, actorId: string): Promise<void> {
  try {
    await withDatabaseTransaction(async (client) => {
      await client.query("set local lock_timeout = '1500ms'");
      const actor = await client.query(
        `select 1 from public.users
          where id = $1 and role = 'admin' and is_active and not must_change_password for share`, [actorId],
      );
      if (actor.rowCount !== 1) throw new ScenarioExamValidationError("Bạn không có quyền quản lý kỳ thi Scenario.");

      // Freeze issuance/redemption first. Do not wait on rows already locked
      // by a submission, review, expiry sweep or feedback worker: those
      // transactions may need FK/authorization locks on rows we hold.
      const exam = await client.query("select id from public.scenario_exams where id = $1 for update nowait", [examId]);
      if (exam.rowCount !== 1) throw new ScenarioExamValidationError("Không tìm thấy kỳ thi hoặc kỳ thi đã được xóa.");
      await client.query("select id from public.scenario_exam_codes where exam_id = $1 for update nowait", [examId]);
      await client.query(`select s.id from public.scenario_exam_sessions s
        join public.scenario_exam_codes c on c.id = s.code_id where c.exam_id = $1 for update of s nowait`, [examId]);
      await client.query(`select i.id from public.scenario_exam_session_items i
        join public.scenario_exam_sessions s on s.id = i.session_id
        join public.scenario_exam_codes c on c.id = s.code_id where c.exam_id = $1 for update of i nowait`, [examId]);
      const feedback = await client.query<{ id: string; active: boolean }>(`select j.id,
          (j.status = 'running' and j.lease_expires_at > clock_timestamp()) as active
        from public.ai_attempt_feedback_jobs j
        join public.scenario_exam_session_items i on i.id = j.exam_item_id
        join public.scenario_exam_sessions s on s.id = i.session_id
        join public.scenario_exam_codes c on c.id = s.code_id where c.exam_id = $1 for update of j nowait`, [examId]);
      for (const job of feedback.rows) {
        // The lease also protects an older worker during a rolling release.
        if (job.active || !await tryLockFeedbackProviderForDeletion(client, job.id)) {
          throw new ScenarioExamValidationError("AI đang xử lý phản hồi cho kỳ thi này. Chưa xóa dữ liệu; vui lòng thử lại sau.");
        }
      }

      // The audit records may themselves contain grades. The existing item FK
      // cascades to AI feedback jobs; all other exam edges are RESTRICT.
      await client.query("delete from public.scenario_exam_audit_events where exam_id = $1", [examId]);
      await client.query(`delete from public.scenario_exam_session_items i
        using public.scenario_exam_sessions s, public.scenario_exam_codes c
        where i.session_id = s.id and s.code_id = c.id and c.exam_id = $1`, [examId]);
      await client.query(`delete from public.scenario_exam_sessions s using public.scenario_exam_codes c
        where s.code_id = c.id and c.exam_id = $1`, [examId]);
      await client.query(`delete from public.scenario_exam_code_subjects cs using public.scenario_exam_codes c
        where cs.code_id = c.id and c.exam_id = $1`, [examId]);
      await client.query("delete from public.scenario_exam_codes where exam_id = $1", [examId]);
      const deleted = await client.query("delete from public.scenario_exams where id = $1", [examId]);
      if (deleted.rowCount !== 1) throw new ScenarioExamValidationError("Không thể xóa kỳ thi. Vui lòng thử lại.");
    });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && (error.code === "55P03" || error.code === "40P01")) {
      throw new ScenarioExamValidationError("Kỳ thi đang có thao tác khác. Chưa xóa dữ liệu; vui lòng thử lại.");
    }
    throw error;
  }
}
