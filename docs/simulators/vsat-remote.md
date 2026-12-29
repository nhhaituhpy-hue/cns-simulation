# VSAT TST · Quản lý từ xa / Remote management

Chỉ dùng trong mô phỏng. Không có tài khoản thiết bị, mật khẩu, SNMP community, OID, socket, địa chỉ quản lý hay ảnh firmware thật. Nhãn RAD/Comtech và “Mô phỏng / Simulation” dùng chung với mặt máy. Không phải bản sao chính thức hay quy trình vận hành trạm.

Simulation only. No device credentials, real MIBs, management traffic or firmware uploads. The two chains use one engine, not a common carrier. Role selection is a training exercise, not website authentication.

## Thực hành / Walkthrough

- **SCPC:** CDM Web → Điều khiển / Control → Modem → chỉnh thông số, Áp dụng / Apply hoặc Hủy / Cancel. BUC / LNB điều khiển nguồn và điện áp LNB qua modem, liên kết sang BUC. BUC Web → Khuếch đại / Amplifier → Mute, gain và suy hao. Thống kê / Statistics lấy trực tiếp từ snapshot. / Change the IF settings, observe receive lock, then check BUC output, temperature and current.
- **TDM/TDMA:** CEL / UHP → Thiết lập trạm / Site setup → Cấu hình mạng / Profiles (Star, Mesh, outroute, RX1/RX2) → Đồng bộ / Timing, TLC, ACM, bộ điều chế / Modulator → IP routing / VLAN → QoS. So sánh số khe được cấp, trạng thái burst, hàng đợi với thông lượng. Căn chỉnh anten / Pointing: xem C/N và Eb/No, chỉnh tại chỗ bằng các trường anten (quyền điều khiển, nguồn `diagram`, không phải lệnh điều khiển motor). / Compare slot grants with burst activity, queue and actual throughput. Pointing is a local dish adjustment while monitoring the receiver.
- **Bảo dưỡng / Maintenance:** Lưu / Save ghi thông số hiệu lực của thiết bị (gồm LNB khi lưu modem/router); Khôi phục / Restore hoặc Reboot bỏ thay đổi chưa lưu. Đổi nhánh / Switch path dùng chuyển dự phòng của engine. Cần xác nhận. Chọn bộ nhớ BUC TST-A/B chỉ lưu, không chạy mã. / Confirm a save, restore, restart or protection transfer. The BUC bank is a stored choice, not a firmware update.
- **RADview EMS / E-NMS:** chọn quyền mô phỏng riêng; mở cây trạm hoặc đường TX/RX → chọn đối tượng → Xem trên sơ đồ / Locate on diagram. Cấu hình / Configuration → chọn thiết bị → Apply → Confirm. Xem lỗi theo mức độ, bấm tên lỗi để định vị. ACK chỉ ghi nhận; Clear bị từ chối khi nguyên nhân còn, chỉ xóa chỉ báo đã hết lỗi. Không sửa nhật ký lệnh. / Follow the station tree and TX/RX topology. Select a device, apply and confirm a change. Filter alarms by severity; select an alarm to locate its source. ACK marks it noticed, Clear removes a recovered indication only.
- **SNMP / Telnet:** CDM Web hoặc BUC Web → chọn giao thức trước hoặc sau khi đăng nhập. Chỉ xem / View only cho phép đọc. Điều khiển / Control mới được ghi, vẫn theo danh sách quyền của bài. Phiên dùng chung theo thiết bị, không dùng chung với NMS. Tắt phiên bằng Đăng xuất / Log out. / Select a protocol independently of HTTP. Each unit has a local role; scenario restrictions still apply. No credentials are needed.

| Mô phỏng / Adapter | Ví dụ lệnh cục bộ TST / Local examples |
| --- | --- |
| SNMP | `GET alarms`, `GET status`, `GET ebNo` (CDM), `GET current` (BUC), `SET mute ON` (BUC) |
| Telnet | `SHOW status`, `SHOW alarms`, `SHOW rxLevel` (CDM), `SET modulation QPSK` (CDM), `SAVE`, `RESTORE`, `REBOOT` |

Tên và kiểu trường ở Danh mục lệnh / Command reference lấy từ `engine-catalog.ts`; khóa không phân biệt hoa thường. Không thực thi shell; giới hạn 96 ký tự, một lệnh, không nhận host, OID, URL hay lệnh ghép. Chỉ lệnh đã định kiểu đi vào `send`. GET/SHOW status và alarms ghi `inspect` cho thiết bị; các truy vấn khác ghi khóa tương ứng. Lỗi cú pháp, dữ liệu ngoài dải và lệnh ghi terminal bị khóa không gửi vào log engine. / Only typed local requests reach the engine. Syntax and terminal authorization errors remain in the local response list. Simulator time drives the chart and event timestamps.

## Đối chiếu nguồn và quyết định / Sources and decisions

Số trang **PDF**, đếm từ 1. Dùng văn bản PDF gốc đối chiếu OCR; số `fig` là chỉ mục ảnh OCR, không phải số hình in. Các trang tham chiếu chỉ chứng minh chức năng liên quan, không xác nhận preset TST hay đảm bảo giống từng pixel.

| Bề mặt | Manual-backed | Training-model / giới hạn |
| --- | --- | --- |
| CEL-230/UHP | CEL-230 General Description & Installation Guide v3.8 tr. 9–10 (IF); CEL TDM/TDMA v3.8 tr. 10–16 §2, 17–19 §2.4, 23, 29 §5.1, 33–37 §6; ảnh `tdma` tr.10 fig004, tr.14 fig011. Tài liệu huấn luyện tr. 26, 31, 43, 140. | Thanh tiêu đề và menu xanh, ô trạng thái tiêu đề xám. Gom nhóm đồng bộ/TLC, thống kê; kênh, địa chỉ thử nghiệm, tải, số khe, điều kiện khóa theo engine. Không mô phỏng từng bản tin, giao thức định tuyến hay toàn bộ thuật toán hub. |
| CDM-570A/AL | MN-CDM570A Rev.1 §7.2–7.4 tr.168–177, §7.4.3 tr.191–194, 220–223. Ảnh `cdm` tr.192 fig273. | Menu xanh đậm, nhóm cấu hình modem, ODU, trạng thái và bảo dưỡng được rút gọn; cấu hình chung FEC/điều chế cho tuyến TST. Không mô phỏng mọi tùy chọn IP Packet Processor hoặc thực thi MIB hãng. |
| BUC PS1-25C | MN-LPOD Rev.10 §4.2–4.5 tr.66–75; §4.5.4.3 tr.82–87 (tr.83: attenuation 0–20 dB, bước 0,25 dB, Mute); §4.5.4.4 tr.88–95. Ảnh `buc` tr.82 fig091, tr.89 fig096. | Nền xanh nhạt, nhóm amplifier, chỉ báo RF và thống kê. Effective gain là quy ước TST. Chọn bank theo ý nghĩa tr.64, 86 nhưng `firmware` **stored-only**, không flash/FTP, không thay đổi tính năng RF. |
| RADview | RADview-EMS (Windows) 3.30 tr.19–20; §3.2 tr.108, 121–122; §7.2 tr.530–533, 542–543 (ACK). Ảnh `rad` tr.122 fig100, tr.232 fig266 (cây quản lý SNMP), tr.530 fig560. | Màu mức lỗi, cây, vùng topology, sự kiện. Đồ thị kết nối có hướng thay bản đồ địa lý; không đặt tọa độ đài. Clear, xác nhận từng lần ghi và 3 mức phiên là quy ước TST. |
| E-NMS | Tài liệu huấn luyện tr.149–154, 157, 161–163, 168; ảnh `training` tr.150 fig148. | Thanh điều khiển và cây tối, đồ thị trên nền trắng; dùng cùng chức năng theo dõi trạm, khác nhánh CEL. Không mô phỏng server phân tán hay cơ sở dữ liệu lịch sử. |

`Remote*.tsx` chỉ giữ lựa chọn giao diện, bản nháp, xác nhận chờ, phản hồi terminal và cửa sổ quan sát. Đồ thị lấy mẫu khi đang mở, một giá trị cuối mỗi giây mô phỏng, tối đa 60 mẫu; không nối khoảng trống. Mất SNMP dừng đồ thị NMS và chặn cấu hình từ xa, không suy ra mất RF; bảng cảnh báo và sơ đồ là hình chiếu của engine bài tập, không giả lập độ trễ polling. Nhật ký ẩn thao tác giảng viên nhưng giữ kết quả chuyển dự phòng tự động. Không tự phát sinh thao tác ghi/điểm khi xem đồ thị. Phiên TST độc lập với quyền người dùng web thật; `state.allowed`, `disabled` và kiểm tra lệnh/replay là các lớp riêng.

## Kiểm tra / Verification

- Node 24: `npx vitest run --maxWorkers=1 tests/vsat/remote*.test.ts*` — protocol, sessions, permissions, device controls, fault/ACK/clear, SNMP outage, chart, real engine transitions and keyboard cancellation.
- `DISPLAY=:1 node tests/vsat/remote-browser.mjs` — Chromium có giao diện trên Box, harness React/engine/CSS Module thật qua loopback. Kiểm tra 1440×1000, 390×844, 320×568; không thay cho QA route, AppShell, auth, thi, DB hoặc ảnh toàn ứng dụng.
