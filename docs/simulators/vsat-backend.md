# VSAT TST — kịch bản và minh chứng / Scenarios and evidence

**Phạm vi / Scope:** `vsat`, schema 1, một chuỗi SCPC hoặc TDM/TDMA cho mỗi bài. Các quy tắc dưới đây là **training-model**, không phải tính năng hay thang điểm do hãng công bố. / One chain per assignment. Persistence, time limits and grading are platform training rules, not vendor specifications.

## Cấp bài / Publication

1. Áp dụng [`0022_vsat_scenario_parameters.sql`](../../database/migrations/0022_vsat_scenario_parameters.sql) sau `0021`, trước khi phân phối bài. Migration mở rộng năm ràng buộc module và khởi tạo hai revision bằng 0; không cấp sẵn bài, không sửa dữ liệu trước đó. / Apply after 0021. The practice and exam pools start empty. No additional worker or service is needed.
2. Lưu nguồn qua `/api/scenario-parameters`. Giao diện soạn bài dành cho admin; API giáo viên vẫn yêu cầu `CNS_TEACHER_SCENARIO_AUTHORING=1` và quyền chủ sở hữu hoặc `manage` đối với nguồn đã có. / Saving does **not** publish. The existing role, grant and optimistic revision gates apply.
3. Chọn **Ôn tập** hoặc **Kiểm tra** độc lập qua `PATCH /api/scenario-libraries`. Mỗi lần xuất bản tạo bản chụp. Muốn thay barem đã công bố, gỡ chọn rồi công bố lại. / Republish to change the active grading key. Learners only see active practice memberships. A scenario deliberately published for practice exposes its solution for study; use a separate exam-only source for confidential tasks.

## Ôn tập / Practice

- `/api/review-scenarios?moduleId=vsat` cấp `membershipId` và bản đã công bố. `POST /api/ai/practice-submissions` yêu cầu `libraryMembershipId`, `scenarioId` và `Idempotency-Key` UUID trùng `payload.runId`. Máy chủ khóa membership và phát lại từ bản đã cấp. / Never send scores, final state or exam prose. On a lost response, retry the **same body and key**. A changed publication requires a new run; a committed receipt remains valid after unpublishing.
- `GET /api/ai/attempt-feedback?practiceSubmissionId=…` chỉ trả báo cáo cho chính chủ. Tính lại từ đề và nhật ký bất biến, không đọc nguồn hiện tại, không dùng AI. Endpoint cũ `practice-feedback` không nhận VSAT. / Practice feedback is deterministic and derived at read time, not a permanently frozen score. Keep the schema-1 replay rules compatible when updating the engine.

## Thi bằng mã / Code-based exams

- Bản thí sinh chỉ có mô tả, trạng thái đầu, quyền thao tác và thời lượng; không phát `steps`, `targets` hoặc `reference`. `runId` là UUID của bài trong phiên, không phải mã thi. PostgreSQL quyết định hạn thi, độc lập với thời gian mô phỏng. / Candidate access requires a valid student, session cookie, owner and live code. The training clock is not the exam deadline.
- `makePayload` gồm `runId`, `scenarioId`, `events`, `now` (ms). Có thể kèm `answer` của thí sinh; tách phần này trước khi phát lại. Máy chủ kiểm phiên, module, revision, đề, thứ tự, thời điểm và kết quả từng lệnh. Bản nháp chỉ được nối tiếp; so sánh JSON theo cấu trúc vì JSONB có thể đổi thứ tự khóa. / A changed written answer must also match the last acknowledged baseline. Reload restores the server draft. A damaged draft does not start a replacement run.
- Nộp môn, nộp cả phiên hoặc hết giờ dùng minh chứng được chấp nhận và lưu kết luận kỹ thuật riêng với điểm giám khảo. Thí sinh chỉ xem nhận xét khi cả môn, phiên và mã đã kết thúc. Không dùng bộ chấm mới thay kết luận đã đóng. / Examiner **Replay VSAT** reconstructs the submitted journal one event at a time, not video. It cannot edit the mark. Missing or incompatible evidence is not reconstructed from the latest source.
- Giới hạn / Limits: API practice 500,000 bytes; exam result envelope 750,000 bytes; the native `evidenceLimit` and JSON validation also apply, whichever is reached first. Replay validates deterministic consistency, not physical presence or the authenticity of client wall time. The exam brief necessarily includes simulated initial conditions; this is not a secure hardware telemetry system.

## Đối chiếu và kiểm thử / References and tests

- Yêu cầu VSAT TST của chủ dự án (29/12/2026), kế hoạch §5.1, §7, §9. Luật dữ liệu theo `database/migrations/0009`, `0011`, `0017`, `0020`, `0021` và `0022`; triển khai tại [`scenario.ts`](../../src/modules/operations/vsat/scenario.ts), [`evaluation.ts`](../../src/lib/scenario-exams/evaluation.ts), [`jobs.ts`](../../src/lib/ai/feedback/jobs.ts). Mục và trang PDF kỹ thuật theo `reference` từng bài, không dùng tài liệu hãng làm nguồn cho cơ chế phân quyền hay chấm điểm.
- Node 24: `npx vitest run --maxWorkers=1 tests/vsat/backend* tests/scenario-exams/queries.test.ts tests/scenario-exams/review-ui.test.tsx`.
- PostgreSQL cô lập / isolated loopback **only**: `tests/integration/scenario-exams.postgres.test.ts -t 'publishes independently'` với `SCENARIO_EXAM_TEST_DATABASE_URL` trỏ `cns_scenario_exams_test`. Chạy riêng; skipped không phải passed. Không dùng `DATABASE_URL` production.
