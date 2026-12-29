# VHF TR7750 · Kịch bản và Ôn tập / Scenarios and practice

**TST — Mô phỏng / Simulation.** Không cấu hình máy thật, không dùng tần số hay thông số riêng của đài. Các tiêu chí dưới đây là bài tập, không phải quy trình nghiệm thu thiết bị của Jotron.

## Dùng trên web

1. Vào `/authoring/vhf` với tài khoản được phép theo layout hiện hành. Chọn **Tạo kịch bản theo từng bước** rồi chọn mẫu hoặc tự soạn. Điền tên, mục tiêu/triệu chứng Việt và Anh, độ khó, căn cứ. Mẫu tạo nguồn mới, không thay thế nguồn cũ. Mở tên bài để sửa từng bước.
2. **Trạng thái ban đầu**: thêm giá trị từ catalog, trạng thái cáp và lỗi. TST dùng mặc định engine cho mục bỏ trống. Hồ sơ bàn phím là lựa chọn công khai dành cho bài tập, không nhập thông tin đăng nhập cá nhân. Nếu giới hạn quyền khởi đầu, cân nhắc cấp riêng `access` và cung cấp mã mô phỏng cho học viên.
3. **Đáp án & chấm điểm**: thêm từng thao tác và điều kiện cuối; xem quyền liên đới trước khi thêm. Có thể bỏ bước rồi chỉnh và thêm lại, chuyển lên hoặc cấp thêm quyền. Sau khi bỏ bước, rà lại quyền vì chúng có thể vẫn cần thiết cho thao tác kiểm tra. **Xem lại → Xem trước** chạy trên chính simulator, cho điểm thử và không nộp bài. Kiểm tra từ đầu đến 100/100 trước khi cấp bài; không phải mọi tổ hợp lỗi, quyền và mục tiêu tùy chỉnh đều có lời giải.
4. **Lưu kịch bản** chỉ ghi nguồn. Tích riêng **Ôn tập** hoặc **Kiểm tra** để công bố. Sửa nguồn không thay bản đang phát hành. Muốn đổi bản cấp cho lượt mới, bỏ chọn và công bố lại sau khi đánh giá ảnh hưởng. Chỉ có thể xóa từ danh sách khi đã bỏ cả hai lựa chọn. Xem [hợp đồng API và quyền](vhf-backend.md).
5. `/review/vhf` chỉ hiển thị `assigned`. Bấm tên bài để mở phiên riêng. **Hướng dẫn giải** mặc định tắt, hiển thị một thao tác còn thiếu, không điều khiển máy hay gửi dữ liệu. Khi đã nộp, đọc kết quả máy chủ; nếu chưa xác nhận, thử lại trong cùng phiên để dùng lại đúng nội dung và khóa. **Làm lại** mở UUID mới. Tải lại không khôi phục thao tác Ôn tập chưa nộp; bản đã nộp dùng con trỏ của hệ thống gắn với tài khoản và bản phát hành.

**English:** Select **EN** on the training page. Create or edit both task texts, set initial conditions, add ordered actions and final checks, then preview. Saving updates the source only. Publish to Practice and Exam separately. In Practice, select the assigned exercise, optionally enable **Step guide**, operate the radio and select **Submit practice**. Retry an unconfirmed request without leaving the attempt. **Restart** begins a new attempt. No live guide or score is provided by this module in exams.

## Vị trí được phép / Allowed workstations

Ở bước 3, bật **Giới hạn vị trí thao tác** và chọn các màn hình thực sự cấp cho học viên. Khi chỉ cho phép MDT, học viên không thể dùng mặt trước hoặc RCMS thay cho MDT. Không nhầm quyền mở vị trí với quyền thay đổi tham số, cấp vận hành, tình trạng thiết bị hay kết nối. Phải có ít nhất một vị trí và có vị trí phù hợp cho từng thao tác cần chấm. Kiểm tra tính khả thi thực tế bằng cách làm thử sau khi cấp Ôn tập. Sơ đồ chỉ để tra cứu, không thay cho kiểm tra BITE tại máy.

`allowedPanels` là lựa chọn riêng của đề. Khi không khai báo, giữ nguyên cách mở bài và định dạng bằng chứng cũ. Bản tóm tắt của thí sinh chỉ nhận danh sách vị trí, không nhận barem. Máy chủ kiểm tra nguồn lệnh với bản đề được cấp, không lấy quyền từ bài nộp. Hai bàn thoại cùng dùng `source: rrc`; đề giới hạn có thêm `operatorPanel` để phân biệt RRC/VCS. Không dùng thông tin nguồn lệnh làm bằng chứng định danh con người hay thiết bị vật lý.

**English:** Step 3 → **Limit workstations**. Select only the stations available in this exercise. This narrows the workspace without granting additional parameter access. Leave unchecked for legacy behavior. Save and publish separately.

## Căn cứ và quyết định

Jotron 7000 Series VHF & UHF Operator, Installation and Technical Manual, Doc. 1300848 Rev. 21. Số trang là **trang PDF**, không phải chỉ số mảng. Cột giữa chỉ mô tả căn cứ thiết bị; chuỗi thao tác, ngưỡng đích cụ thể, lỗi và điểm là **training-model**. Sửa `samples` và kiểm lại `tests/vhf/training.test.ts` khi chuyên gia thay đổi bài. Không hồi tố thay bản đã cấp.

| Mẫu `vhf-tst-*` | Manual-backed | Quy ước TST và bằng chứng |
|---|---|---|
| `local` | §3.1, §3.3, §5.1, §11.2.2, tr.28–31, 39–40, 75, 167 | TX ban đầu tắt; bật, CH 02, bật SQ RX, PTT có sidetone, nhả. Kiểm tra đường tiếng mô phỏng, không xác thực âm thanh ngoài trình duyệt. |
| `channel` | §11.1.1, §11.2.2, tr.164–165, 167 | 118.000 → 118.005 MHz; bước kênh do engine xác định. Store và Recall CH 100, đối chiếu bộ nhớ chạy với designator. Không coi thao tác chọn số là lệnh lưu. |
| `squelch` | §11.3.4.2, tr.206–207 | Dải hãng −5…42 dBµV; tín hiệu bài 18, ngưỡng đầu 35. Chọn 8…12 và xác nhận RX audio. Không đổi mặc định catalog. |
| `swr` | §3.1.5, §11.2.4.1, §12.4, tr.29–30, 175, 222–223 | SWR trên khoảng 3:1 đã tự giảm công suất; phải đọc PA qua BITE, chủ động chọn LOW, ACK và không thử phát. ACK không xóa sự cố. |
| `standby` | §11.2.4.1, §12.4, tr.175, 222–223 | TX Main, alarm PA, kiểm tra BITE rồi ACK, chờ TX standby và dự phòng tiếp quản. Chỉ mô hình chuyển cơ bản. |
| `supply` | §3.5, tr.47–48 | AC đã mất, PSU đang dùng DC. Rút DC phải thực sự mất nguồn, nối lại AC trước DC, chờ TX. RX có nguồn riêng. |
| `lan` | §7.1, §9.5–9.6, tr.108, 151–152 | Hai đường mất, kiểm tra PTT local trước khi nối LAN1 và LAN2; kiểm tra RCMS và SIP. Không phát bản tin mạng thật. |
| `service` | §11.2.4.1, §11.3.4.1, tr.176, 204 | Tắt Service tại TX rồi RX, thử PTT RRC và nhả. Tự thoát vì hết giờ không thay thế bằng chứng chỉnh tay. |
| `timeout` | §11.2.4.2, tr.181 | Ngưỡng huấn luyện 5 giây. Giữ PTT để tái hiện kẹt, đợi sự kiện timeout, nhả trước khi thử ngắn và nhả lại; không ép lỗi kẹt vĩnh viễn. |
| `mic` | §5.1, §11.2.4.2, tr.75, 177–179 | Audio và key đang ở Line, đổi lần lượt sang Mic, thử PTT và nhả. Không yêu cầu cấp quyền microphone. |

## Phạm vi bằng chứng

- `scenario.ts`: schema VHF v1, tên nguồn đồng nhất `name === title`, hai ngôn ngữ, danh sách quyền theo engine. Không nhận trường lạ. `scenarioBrief` không chứa `steps`. Profile tùy chọn `TST-A`/`TST-B` chọn mã thực hành công khai thay mặc định (§11.1, tr.164); không phải cơ chế bảo mật. Không lưu mã gõ vào nguồn hay nhật ký. Không dùng kết quả PIN giả lập để xác thực website.
- Replay từ điều kiện đầu và thời gian mô phỏng, đối chiếu chuỗi, nguồn, giá trị, kết quả chấp nhận và `runId`/`scenarioId`. Không nhận trạng thái cuối hoặc điểm tự khai. Bằng chứng chứng minh tính nhất quán của thao tác mô phỏng, không xác thực người thật đã nhấn phím. Tối đa 32 tiêu chí. Giới hạn nhật ký do engine kiểm tra; không tự cắt khi quá giới hạn.
- Chỉ tiêu thụ mỗi sự kiện được chấp nhận một lần theo thứ tự thao tác. Kiểm tra lại giá trị cuối, kể cả độ rộng kênh suy ra duy nhất từ designator; các điều kiện `state` chỉ được tính khi đủ thao tác. Mỗi tiêu chí cùng trọng số, điểm kỹ thuật làm tròn từ tỷ lệ đạt, `SOLVED` chỉ khi đủ mọi tiêu chí. Tham số `stored-only` chỉ chứng minh giá trị, không chứng minh thay đổi RF. Nguồn lỗi tĩnh tồn tại từ đầu tới hết lượt, xóa khi kết thúc lượt; khôi phục được mô hình hóa bằng tham số hoặc dây dẫn, không cho học viên xóa lỗi giảng viên.
- Kiểm thử hẹp: `npx vitest run --maxWorkers=1 tests/vhf/training.test.ts tests/vhf/training-ui.test.tsx tests/vhf/training-flow.test.tsx`. `training-flow` thao tác qua MDT thật trong jsdom, thay riêng biên HTTP; không thay kiểm tra PostgreSQL, quyền đăng nhập và QA trình duyệt.
