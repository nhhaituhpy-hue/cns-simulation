# VSAT TST · Đối chiếu màn hình quản lý từ xa

Trang PDF tính từ 1. Đối chiếu tài liệu và mã nguồn, không xác nhận cấu hình của đài. TST không kết nối thiết bị hay nhập thông tin xác thực thật.

## CDM-570AL · MN-CDM570A Revision 1

| Trang PDF | Tài liệu và phạm vi thực hiện |
| --- | --- |
| 168–180 | Phân biệt SNMP, Telnet và HTTP. HTTP dùng thanh tiêu đề xanh, hàng tab chính và tab con. Home hiển thị số liệu mô phỏng thay ảnh chào và firmware. Không giả lập tài khoản Admin, FAST, IP Packet Processor hoặc CRS. |
| 175–176, 192–194, Hình 7-12 | Configuration → Modem: Interface / Framing (chỉ Unit Interface Type), Transmit và Receive cạnh nhau, Tx Power Level riêng. Submit, Config Tx, Config Rx, Config Power Level áp dụng từng nhóm; đổi trang bỏ nháp. Mỗi trường đã đổi là một lệnh web, không phải giao dịch nguyên tử. TST nhập dBm có dấu thay vì ngầm hiểu dấu âm, rolloff theo %, MODCOD/tốc độ/rolloff chung hai chiều. Carrier là bật/tắt phát, không phải CnC. |
| 215–216, Hình 7-24 | Configuration → Overhead → AUPC → Submit. Chỉ đóng/mở vòng bù của engine, không đặt ngưỡng, EDMAC hay CnC-APC. |
| 178, 220–221, Hình 7-26/27 | Configuration → BUC hiển thị trạng thái và mở phiên LPOD riêng; không giả lập FSK hoặc cấp nguồn BUC từ modem. Configuration → LNB → Submit LNB Controls dùng hai trường TST cấp nguồn và điện áp đặt. LNB Status không giả lập đo dòng hay điện áp thực. |
| 222–224, Hình 7-28/29 | Status → Modem Status: số thu, bù AUPC và trạng thái nhánh. Định vị, ACK/Clear là tiện ích TST, không phải nút gốc của trang chỉ đọc. Status → System Logs → Modem: nhật ký lệnh đã lọc thay cho bộ đệm sự kiện; không giả lập con trỏ, xóa log hay Alarm Mask. |
| 191, 220, 226, 233 | Maintenance (Save/Restore/Reboot/Switch path) và Statistics tách khỏi menu hãng. Một bản lưu theo thiết bị, không phải 10 vị trí Save/Load hay quyền Admin. Biểu đồ TST không thay cho bộ đếm IP hoặc Performance đo CPU. |

## CEL-230 / UHP

| Nguồn và trang PDF | Đối chiếu với RemoteDevice |
| --- | --- |
| CEL-230 General Description and Installation Guide 3.8, 8–10; UHP training, 10–12 | Tài liệu phần cứng mô tả cổng LAN, đường thu và nguồn; bài giảng mô tả frame, burst và kiến trúc UHP-2XX. Không dùng hai nguồn này để khẳng định bố cục web. |
| CEL TDM/TDMA User Manual 3.8, 14–16 | Profiles quản lý nhiều cấu hình Star/Mesh; đặt Outroute trong TDM/SCPC RX, Timing theo Location/Value và TLC riêng. TST gộp vào Profiles và Timing / TLC; không có danh sách nhiều hồ sơ, phép tính DTTS hoặc đủ tham số TLC. Trang 15 nêu chọn RX1/RX2 cho CEL-200/100, chưa xác nhận cho CEL-230. |
| Cùng tài liệu, 23, 26–27, 29–30 | Hãng hiển thị dự phòng ở Overview, nạp cấu hình qua Advanced → System → Save/load và theo dõi RF tại Maintenance → Pointing. TST cho Pointing thành mục riêng, chỉnh anten tại chỗ; Maintenance lưu trạng thái bài, không nhập tệp OPT. |
| Cùng tài liệu, 33–38, Hình 35, 37–39 | Overview có các vùng trạng thái, liên kết chi tiết và cây lệnh phân biệt cấu hình với thống kê. TST dùng bảng Control Panel với liên kết sang cấu hình và biểu đồ tổng hợp; chưa có các màn Demodulator, Modulator và Network với Unit state, FpLost, DttsCor, FrqCor riêng. |

## RADview-EMS (Windows) 3.30

| Trang PDF | Đối chiếu với RemoteNetwork / RemoteEvents |
| --- | --- |
| 19, 108–109, Hình 3-7 | Network Manager có Topology gồm cây, bản đồ và Event Browser, cùng workspace Jobs và Configuration. TST SCPC hiển thị cây trạm có tìm kiếm, đường TX/RX và Event Browser bên dưới (Hình 3-17, tr.122). Events và Alarms có tab riêng; không mô phỏng Jobs hoặc thanh phiên máy chủ. Không áp kết luận này cho E-NMS của TDMA. |
| 153, Bảng 3-17 | SNMP của từng cấp có timeout, retries và polling interval. TST chỉ báo tình trạng truy cập, không gửi truy vấn thật hoặc cho đặt các tham số này. |
| 529–532, 542–545 | Trang 529 là thông tin dịch vụ Front End chỉ đọc. Event Browser từ trang 530 quản lý sự kiện từ trap, có lọc, Acknowledge, Locate on Map và ghi chú. TST lọc mức độ, định vị trên sơ đồ, ACK và Clear theo trạng thái engine. ACK không sửa lỗi. Events là lịch sử thao tác, không phải cơ sở dữ liệu trap hay chức năng ghi chú của hãng. |
