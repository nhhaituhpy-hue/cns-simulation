# VHF Jotron TR7750 — tích hợp Kịch bản, Ôn tập và thi bằng mã

Đây là **mô hình huấn luyện TST**, không kết nối máy thật. Giao thức lưu bài, chấm điểm, thời hạn và phân quyền dưới đây là quy ước của CNS Simulation Lab, không phải tính năng được Jotron chứng nhận.

## Dữ liệu và quyền

- Giữ nguyên `moduleId: vhf`; adapter `src/lib/scenario-parameters.ts` dùng schema VHF v1 và parser của máy. `name` khớp `title`. Trình soạn lưu bản nguồn qua `/api/scenario-parameters`; quyền admin hoặc teacher có rollout và owner/grant, kiểm tra revision như trước. Lưu nguồn không tự công bố.
- Migration `0021_vhf_scenario_parameters.sql` mở rộng năm CHECK (assignment, membership, revision, môn trong mã và bài trong phiên). Khởi tạo hai revision `practice`/`exam` bằng 0 nếu chưa có. Không chèn bài, không sửa snapshot, không bật AI hay thêm môn vào kỳ thi legacy. Thử trên bản sao cô lập trước khi phát hành; các ALTER cần khóa bảng. Cần có migration trước khi công bố VHF. Tránh hạ schema khi đã có bản ghi VHF.
- Công bố từng kho qua delta PATCH `/api/scenario-libraries` với `expectedRevision`; bỏ chọn và công bố lại để đổi bản đã cấp cho **lượt mới**. Ôn tập đọc `assigned` từ `/api/review-scenarios?moduleId=vhf`. Mỗi mã có thể chọn tối đa một môn cho mỗi adapter. Không cấp môn từ nguồn chưa xuất bản.

## Nộp và chấm

- Ôn tập: POST `/api/ai/practice-submissions` với `libraryMembershipId`, `scenarioId`, `moduleId`, `payload`. UUID lượt = `Idempotency-Key` = `payload.runId`. Khóa và so sánh bản công bố, replay trước khi lưu. Nếu mất phản hồi, thử lại nguyên body và key; tra bản đã nhận trước khi kiểm tra kho hiện tại. GET `/api/ai/attempt-feedback?practiceSubmissionId=…` chỉ trả cho chủ bài. URL giữ tên cũ, không gọi mô hình.
- Thi: SQL chọn membership Kiểm tra đang hoạt động và đóng băng định nghĩa khi bắt đầu môn. Trình duyệt nhận `scenarioBrief` không có `steps`, vẫn có cấu hình, lỗi và quyền cần để mô phỏng cục bộ. Thí sinh không thấy chấm trực tiếp hay gợi ý. `runId` phải bằng UUID bài trong phiên. Khi tải lại, dùng bản lưu server đúng bài, module, kịch bản và revision. Bản lưu không thể replay không được tự thay bằng trạng thái khởi tạo. Nhật ký mới phải nối tiếp phần đã được server nhận, không cho tab cũ ghi lùi. Không đảm bảo phục hồi thao tác sau lần lưu cuối nếu tab đóng đột ngột.
- Bằng chứng gồm `scenarioId`, `runId`, `now`, `events` và riêng thi có thể có `answer` (ba ô chẩn đoán, không tham gia replay). Không nhận cấu hình cuối, kết luận SOLVED, điểm, PIN hay âm thanh từ client. Replay đối chiếu chuỗi lệnh, kết quả chấp nhận/từ chối và đồng hồ mô phỏng. Đây là kiểm tra tính nhất quán, không phải chứng thực thao tác vật lý hay bí mật PIN. Giới hạn sẵn có của request và engine áp dụng đồng thời; không cắt nhật ký để chấm.
- Kết quả kỹ thuật 0–100 và các tiêu chí Việt/Anh tách khỏi điểm giám khảo. Lưu bài, nộp môn, nộp phiên và hết hạn dùng cùng evaluator. Phiếu thi và nhận xét sau khi được phép công bố dùng kết quả kỹ thuật server đóng băng. Phiên đang mở không trả nhận xét cho thí sinh dù đã nộp một môn. Không lấy nguồn mới để bù cho snapshot thiếu.

## Căn cứ và kiểm thử

Jotron 7000 series, Doc. 1300848 Rev. 21: §11.1.1, PDF 164–165 (kênh và tần số); §11.3.4.2, PDF 206–207 (RX, RSSI SQ level −5 đến +42 dBµV, mặc định 20); §12.4, PDF 222 (TX BITE/Alarms). Bài mẫu SQ dùng 35 → 10 dBµV và kiểm tra âm thanh thu; đây là giá trị bài tập, không thay mặc định của hãng. Adapter không sao chép thuật toán RF hoặc quy tắc chấm từ UI; xem `src/modules/operations/vhf/scenario.ts` và engine.

- `npx vitest run --maxWorkers=1 tests/vhf/backend` — parser/DTO, JSONB, giữ khóa khi thử lại, loại minh chứng sai, cô lập adapter, chấm hai ngôn ngữ, mở lại môn. `backend-device.test.tsx` thao tác MDT thật qua host thi, mock ranh giới Next/ghi server rồi kiểm lại bằng evaluator thật.
- `npx vitest run --maxWorkers=1 tests/integration/scenario-exams.postgres.test.ts -t VHF` — chỉ với `SCENARIO_EXAM_TEST_DATABASE_URL` chỉ rõ PostgreSQL loopback cô lập `cns_scenario_exams_test` có quyền tạo DB tạm, không dùng `DATABASE_URL`. Kiểm từ lưu nguồn, phát hành độc lập, nộp và đọc lại tới cấp mã, bắt đầu môn, từ chối bản sai/cũ, bỏ công bố, sửa nguồn và nộp phiên. Không có biến kiểm thử thì test bị bỏ qua, không phải đã xác minh PostgreSQL.
