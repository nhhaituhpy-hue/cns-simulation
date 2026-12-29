# VSAT TST — Kịch bản và Ôn tập / Scenarios and practice

**Mô phỏng / Simulation.** Chỉ dùng dữ liệu TST. Không kết nối thiết bị, không phát sóng. Các mục tiêu, thứ tự chấm và trị số bài tập là `training-model`, không phải quy trình khai thác hay cấp phép phát. Đặc biệt, thử AUPC trong bài không cấp quyền dùng AUPC trên mạng thật (CDM, Phụ lục E, PDF 495).

## Soạn bài

1. Tại `/authoring/vsat`, chọn **Tạo kịch bản theo từng bước** → **Mẫu huấn luyện** hoặc **Tự soạn**. Bấm tên một bản nguồn để sửa. Chọn SCPC hoặc TDM/TDMA trước khi cấu hình; đổi chuỗi sẽ yêu cầu xác nhận nếu cần xóa cấu hình và tiêu chí cũ. Nhập tên, mục tiêu và triệu chứng bằng cả hai ngôn ngữ; không ghi lời giải, thông tin đăng nhập hay dữ liệu trạm thật trong đề. Chọn độ khó, tài liệu và giới hạn thời gian mô phỏng (5–14.400 giây).
2. **Trạng thái ban đầu**: tìm theo tên hoặc mã tham số, thêm các giá trị khác mặc định. Chọn lỗi cố định, cắm/rút cáp. Tham số và cáp bỏ trống dùng mặc định engine. Học viên không thể tắt lỗi giảng viên: nếu yêu cầu khôi phục, chọn thay đổi cấu hình, cáp hoặc tuyến dự phòng phù hợp. Không lấy ACK làm bằng chứng đã sửa lỗi.
3. **Đáp án & chấm điểm**: thêm 1–24 thao tác theo trình tự; xem quyền sẽ cấp trước khi thêm. Dùng **Lên** để sắp xếp và **Gỡ để sửa** để đưa bước về trình nhập. Rà lại quyền bổ sung sau khi gỡ. Cài riêng TX, RX, dịch vụ, giới hạn cảnh báo, mất gói, thông lượng, dự trữ, yêu cầu burst và tuyến dự phòng. Nếu chỉ cô lập TX, bỏ dịch vụ và TX, kiểm tra lại ngưỡng dự trữ và mất gói.
4. **Xem lại** → **Xem trước**: tự giải trên simulator đến 100/100. Bản nháp sai kiểu, ngoài dải, thiếu quyền hoặc chứa bước ghi không đổi hiển nhiên bị từ chối. Đây không phải bộ chứng minh mọi tổ hợp tự soạn đều giải được. **Lưu kịch bản** chỉ ghi bản nguồn, có kiểm tra phiên bản và đọc lại. Tích riêng **Ôn tập** / **Kiểm tra** để công bố; sửa nguồn không tự thay bản đã cấp. Muốn thay phiên bản công bố cho lượt mới, đánh giá ảnh hưởng rồi bỏ chọn và công bố lại. Chỉ xóa nguồn sau khi bỏ cả hai lựa chọn.

## Học và xem lại minh chứng

Tại `/review/vsat` chỉ có bài được giao. **Hướng dẫn giải** mặc định tắt. Khi bật, bài chỉ gợi ý thao tác tiếp theo dựa trên nhật ký của lượt hiện tại; không tự thao tác. Dùng **Sơ đồ khối** → nút khối hoặc **Đối tượng** để kiểm tra; **Đường truyền** → đổi giá trị → **Áp dụng** để ghi. Đấu cáp ở **Mặt sau**. Dùng **CDM Web** hoặc **CEL / UHP** → **Điều khiển** → **Bảo dưỡng** → chọn thao tác → **Xác nhận** để chuyển tuyến hoặc lưu. Chờ khởi động và AUPC khi cần. Thời gian mô phỏng tiếp tục chạy đến khi nộp, kể cả khi ẩn hoặc tạm dừng hiệu ứng gói tin.

**Nộp bài ôn tập** khóa thao tác. Khi chưa xác nhận do lỗi mạng, **Thử lại** ngay trong lượt cũ để gửi đúng nội dung và khóa cũ. Kết quả đọc từ máy chủ. **Phát lại minh chứng** cho xem dữ liệu thao tác, thời gian, trạng thái và cảnh báo ở từng mốc trong lượt vừa nộp hoặc bản xem trước. **Làm lại** tạo lượt khác, tắt hướng dẫn. Tải lại trang không phục hồi nhật ký Ôn tập trong bộ nhớ; con trỏ kết quả đã nộp gắn với tài khoản và bản phát hành. Không có hướng dẫn giải trong kỳ thi hay chế độ tự do.

## English — author, practise, assess

1. Select **EN** at `/authoring/vsat`. Choose **Create scenario step by step** and a template or **Blank**. Open an existing title to edit. Pick the chain first; switching chains resets equipment and grading settings. Enter both language versions of the task, source reference, difficulty and simulation limit. Never include real station data or credentials.
2. Under **Initial state**, add only deviations from TST defaults. Use cable or setting changes for recoverable faults. Injected faults persist. Under **Answer & grading**, add ordered actions, check their permissions and configure final service, RF, traffic, alarms and standby targets. Removing steps does not revoke permissions. **Review** → **Preview** and solve your task before release. **Save scenario** stores a source only; publish separately to **Practice** or **Exam**. Existing published copies are frozen.
3. At `/review/vsat`, open an assigned exercise. **Step guide** is optional and local. Inspect via **Block diagram** → **Object**, edit via **Link** → **Apply**, connect via **Rear panel**, or use **CDM Web** / **CEL / UHP** → **Control** → **Maintenance** → **Confirm**. Wait for boot or feedback when required. **Submit practice** freezes the attempt. **Retry** without leaving the page after an uncertain network response. Read server checks, then use **Replay evidence** to step through the current journal. **Restart** creates a new run. Reloading does not restore unsent practice actions.
4. Every ordered action and each of the five checks below carries equal weight. Only 100/100 is SOLVED. Acknowledgement does not remove an active alarm. Simulated time, not animation speed, is graded. An idle slot is not a failure if the engine granted TDMA capacity. Safety violations remain even after recovery.

## 12 mẫu / Templates

Nguồn do chủ dự án cấp, số trang **PDF** (bắt đầu từ 1). Cột tài liệu chỉ xác nhận chức năng liên quan; tình huống, ngưỡng, ánh xạ thiết bị và điểm là quy ước TST. Không phân phối bản gốc.

| Mã `vsat-tst-…` / Task | Căn cứ / Function | Mục tiêu TST / Evidence |
|---|---|---|
| `carrier` · Đưa SCPC vào hoạt động / Commission SCPC | CDM-570A/570AL Rev. 1 §6.3.2.3.5, §6.3.2.4.5 PDF 120, 129 | CDM → TX 1200 → RX 1400 MHz → carrier ON → TST · E1. Không mở phát sớm. |
| `rain` · Suy hao mưa / Rain fade | CDM §6.3.3.6, App. E, §E.3 PDF 148, 495–497 | Rain → AUPC → chờ chu kỳ đầu 4 s → CDM. Mưa 6 dB, dự trữ ≥ 2 dB; giả định phản hồi hai đầu TST, không mô phỏng toàn bộ framing. |
| `pointing` · Căn anten / Pointing | CEL TDM/TDMA v3.8 §5 PDF 28–30 | Đọc anten, hiệu chỉnh phương vị 184° → 180°, đọc lại C/N. |
| `hot` · Cô lập TX / Thermal isolation | LPOD Rev. 10 §4.5.4.4.6 PDF 95–99; CDM §10.3.1.2.2 PDF 412 | BUC → Mute ON → CDM. TX OFF, RX ON, không yêu cầu dịch vụ; giữ cảnh báo nhiệt và mute. |
| `lnb` · Nguồn thu / LNB supply | CDM §10.3.1.1.2.2.1, §10.3.1.2.2 PDF 409, 412 | LNB → LNB power ON → CDM; kiểm tra khóa. |
| `e1` · Mất E1 / E1 interruption | Megaplex-4100 v2.0 Ch. 4 TS Assignment PDF 328–333 | MP4100 → G.703 → cross-connect → TST · E1. |
| `sync` · Đồng bộ / TDMA sync | CEL TDM/TDMA §2.3 PDF 14–16 | CEL → Star → TDMA timing ON → Hub. |
| `qos` · Nghẽn tải / Congestion | CEL TDM/TDMA §2.4 PDF 16–18 (routing/SVLAN) | CEL → routing ON → VLAN 100 → MIR 2048 kb/s → LAN. QoS và hàng đợi là mô hình TST. |
| `snmp` · Mất quản lý / Management loss | RADview-EMS Windows v3.30 Table 3-17 PDF 153 | RADview → MP4100 → TST · E1. Mất SNMP vẫn có tải, cho phép một cảnh báo. |
| `backup` · Dự phòng / Standby transfer | CDM §N.3 PDF 572–573 | CDM → Standby → TST · E1. Chuyển có kế hoạch, không tái tạo toàn bộ CRS. |
| `star` · Khởi tạo Star / Star commissioning | CEL TDM/TDMA §2.3 PDF 14–16 | CEL → Star → outroute 1500 MHz → TDMA timing → modulator ON → Hub. |
| `power` · Khôi phục / Power recovery | CEL-230 v3.8 §2.2.4 PDF 13 | CEL → AC IN → chờ boot → routing ON → Save → LAN. Boot 3 s và chính sách lưu là TST. |

## Kiểm chứng và giới hạn / Verification and limits

- `scenario.ts`: schema v1, `name === title`. Brief thi chỉ chiếu trường công khai, không có `steps`, `targets` hay `reference`. `makePayload` chỉ gồm `runId`, `scenarioId`, `now`, `events`. Replay từ điều kiện đầu, đối chiếu đúng phạm vi, số thứ tự, mốc thời gian, lệnh, nguồn, kết quả, lý do và trước/sau. Thứ tự khóa JSON không quan trọng. Không tin điểm hoặc trạng thái do client gửi. Giới hạn 1.200 sự kiện và 24 giờ mô phỏng; không tự cắt nhật ký. Replay xác nhận tính nhất quán, không chứng minh danh tính người nhấn nút hay thời gian thực.
- Mỗi thao tác đã chấp nhận được dùng một lần theo thứ tự. Thay đổi phải có hiệu lực. Đảo điều kiện làm mất các bước phụ thuộc. Không xác nhận dịch vụ trước khi có dịch vụ đích. Năm tiêu chí bổ sung: an toàn, trạng thái link, tải/mất gói, cảnh báo đang hoạt động, thời gian. Điểm là phần trăm số tiêu chí đạt làm tròn; `SOLVED` đòi hỏi đủ tất cả. Mở phát/chuyển tuyến sớm hoặc tạo cảnh báo quá công suất không được xóa bằng sửa lại trạng thái cuối. Burst xét `allocated > 0`, đồng bộ, dịch vụ và hàng đợi trống, không lấy mẫu một khe tức thời. Trường `stored-only` không chứng minh hiệu ứng RF.
- Node 24: `npx vitest run --maxWorkers=1 tests/vsat/training*.ts*`. `training-flow` dùng thiết bị thật của ứng dụng trong jsdom cho cả 12 mẫu, thay riêng HTTP. Không thay thế kiểm thử PostgreSQL, bảo vệ route, quyền người dùng hay kiểm tra phát hành.
