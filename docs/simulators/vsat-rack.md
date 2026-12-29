# VSAT TST · Tủ máy / Rack

`Rack.tsx` chọn `rack`, `rear`, `mp` hoặc `cdm` từ cùng `PanelProps`. SCPC lắp MP4100 + CDM-570AL L-band; TDMA lắp CEL-230. `RackFaces` dựng nhãn, đèn, card và bộ chọn; `RackRear` dựng đầu nối; `RackConsole` dùng chung phím và hộp sửa. `rack-menu.ts` ghi đường dẫn/phím tắt/trang PDF (`0` = TST), `rack-ports.ts` ghi lịch đấu cáp, `rack-status.ts` chiếu số đo. Mọi cấu hình/nguồn/boot, chọn dự phòng và alarm đều đọc từ engine. UI chỉ giữ con trỏ, đường dẫn, vai trò bàn giám sát TST, thời điểm nhấn phím và nháp tạm. Không lưu thông tin đăng nhập. Đổi mặt máy hoặc mất nguồn bỏ nháp. `ENTER`/Áp dụng đổi running; lưu riêng mới thay đổi stored. Các giá trị, biên, bước và kiểm tra lấy từ `engine-catalog`, không đặt default thiết bị trong UI.

## Đối chiếu PDF và ảnh OCR

Số trang dưới đây tính từ đầu file, không dùng số chân trang. Vẽ lại bằng HTML/CSS/SVG, không nhúng ảnh gốc. Tham chiếu OCR theo số `fig` trong từng index; đã so với bố cục Chromium của component. Nhãn vật lý tiếng Anh, lớp thao tác Việt/Anh. Wordmark dựng lại có dấu “Mô phỏng / Simulation”, không phải bản vẽ cơ khí hoặc phần mềm chính thức.

- **MP4100 — manual-backed.** Ver. 2.0, ch. 2, hình 2-2, 2-3, bảng 2-2, PDF 126–127 (OCR fig070, 071; tổng thể fig024 PDF 41): khay sau PS-A/B, I/O 1–5, CL-A/B, I/O 6–10; mặt trước chỉ có POWER SUPPLY B/A, SYSTEM ALARM/TEST. `Flashes in red when a major and/or critical alarm has been detected` (127). Hình 2-6 và bảng 2-3, PDF 131–132: CONTROL, ETH và CL. Không gắn LCD/phím giả lên vỏ RAD.[1]
- **MP4100 — bàn giám sát.** Ch. 3 hình 3-1 PDF 144 (`Decompressing to RAM`), bảng 3-2 PDF 150, hình 3-3 PDF 152 (OCR fig082), PDF 157–158, 163–165: Monitor / Technician / Administrator, năm nhánh, ESC, !, &, %, # và hết hạn mặc định 3 phút. Ch. 4 PDF 227, 240 và hình 4-120 PDF 336 (`Start TS[1 - 31]`); ch. 1 PDF 54–55: ma trận DS0. Ch. 6 hình 6-6 PDF 447: Active Alarms, History Alarms, Timing; PDF 588–589: Diagnostics.[1]
- **CDM-570AL — manual-backed.** MN-CDM570A Rev. 1, §3.2 hình 3-3 và bảng 3-1 PDF 64–65 (OCR fig046): Rx/Tx N, DB25 DATA, RJ-45 traffic và M&C, DB9 điều khiển 1:1, G.703 và ALARMS DB15. §6.1 PDF 103–106 (OCR fig102; tổng thể fig021 PDF 40): tám LED, trái/phải di chuyển, lên/xuống thay đổi, ENTER và CLEAR. Màn hình thực là VFD xanh `two lines of 24 characters each`, không phải LCD. Bảo vệ màn hình sau một giờ, nhấn phím trở lại. §6.3 PDF 109–111, 115–126, 129, 135: SELECT, Rem, All, Tx, Rx, TI; Frq 950–2250 MHz, 100 Hz/bước trên AL. Monitor/Info/Save/Load/Util PDF 143–158. ODU §10.3 PDF 405–412: TX On/Off, nguồn và điện áp LNB, giám sát ngoài trời. Phụ lục N PDF 572–573: chuyển mạch L-band 1:1.[2]
- **CEL-230 — manual-backed.** v3.8 §1.5.3–14, PDF 9–11, hình 5–6 (OCR fig007–008): TX OUT, RX1/2, miniUSB, LAN1/2, AC và RESET; sáu chỉ thị SYSTEM/ERROR/LOCK/RX1/RX2/TX. SYSTEM nháy bình thường mỗi giây; LOCK theo khóa thu. PDF 9 cảnh báo `ANY OPERATIONS WITH IF TX CABLE SHOULD BE PERFORMED WITH 24 V SUPPLY VOLTAGE TURNED OFF`. Mặt sau TST có nhắc an toàn, không phải quy trình thao tác thật.[3]

## Quyết định training-model và giới hạn

- Giữ bề mặt máy đúng chức năng chính. LCD xanh lá, cụm phím và lựa chọn vai trò **tách riêng** cho terminal MP, không phải phần cứng RAD. Một card E1 TST tại I/O 1, CL-A; CL-B trống. Dự phòng MP là hai ngõ nguồn quy ước AC/UPS, DC/UPS; không có mô phỏng chuyển CL hay rút card nóng. Lỗi card của engine đại diện card hỏng. Mô hình gọn một TS/đấu chéo, một bản lưu/máy, không mô phỏng mọi DB/slot/tệp; `%` hỏi lưu, `#` bỏ nháp. Các nhánh kiểm tra là chỉ đọc (không phát test, tạo loopback hay BERT). Monitor không ghi; Technician thêm chẩn đoán và ACK/clear; Administrator mới đổi tham số MP. Quyền kịch bản vẫn do engine kiểm tra.
- VFD và bàn phím vận hành phần menu dùng cho TST, không nhân bản mọi tùy chọn firmware. All bước tuần tự qua trường được phép, Code là tỷ lệ FEC; điều chế/tốc độ dùng chung Tx/Rx. Không tách thuật toán FEC, FAST, EDMAC, BERT, Serial M&C, lưu nhiều vị trí hoặc warm-up tùy chọn. Giữ phím bằng bàn phím dùng nhịp lặp của hệ điều hành; không cam kết 15 Hz. VFD bảo vệ tĩnh thay cuộn. Boot dùng thời gian engine. Rem ánh xạ phiên điều khiển Ethernet mô phỏng `access` nguồn `web` chứ không tạo phiên thật; khóa ghi cục bộ khi đang control. Các phím khác ghi `front`. BUC Gain/Att là lối tắt huấn luyện; LNB giới hạn theo catalog. Không có trường stored-only mới riêng cho rack.
- Bộ chọn 1:1 **ngoài** mặt máy vẫn thao tác được khi nhánh chính hỏng, nếu còn nguồn/cáp chọn. A/B biểu diễn nhánh engine, không mô phỏng relay vật lý. Đèn và trang alarm dùng cảnh báo TST, không tái hiện toàn bộ ưu tiên lỗi firmware. ACK không sửa lỗi; chỉ xóa lịch sử sau phục hồi. Mô hình LED CEL lược mã nháy lỗi thành nháy/sáng, TX theo burst. RESET CEL chỉ khởi động lại, không xóa mặc định. Đèn nháy CSS dừng theo reduced motion.
- `rear` chỉ hiển thị cổng đang lắp và có tác dụng trong engine; không dựng ngõ AUX, BNC dự phòng, ground, jack tùy chọn và pinout không mô phỏng. Mỗi cáp dùng một thao tác hai trạng thái; jack ăng-ten là ký hiệu tuyến RF. Đảo cáp là lỗi IF của huấn luyện viên ở chế độ tự do. Switch LAN, patch, UPS/PDU là phần tử TST không gán model hãng. Để đọc/chạm được trên di động, chia hàng thay vì thu nhỏ mặt máy; LED và mặt chữ cùng thiết bị là một vùng mở, các jack patch và khe lắp có đích riêng.

## Kiểm chứng hẹp

Node 24: `npx vitest run --maxWorkers=1 tests/vsat/rack*.test.*` (18 ca). `DISPLAY=:1 node tests/vsat/rack-browser.mjs [thư-mục-ảnh]` bundle component thật và engine trên Chromium có giao diện, không dùng mạng/DB. Đã kiểm 60 tổ hợp ngôn ngữ, panel, profile và kích thước gồm 1440×1000, 390×844, 320×568; không tràn ngang theo phép đo DOM, không có lỗi console/page. Thử đổi carrier bằng phím, rút RX1, sửa TS đến khi đèn ALARM đổi. Đây không phải kiểm thử toàn route, phân quyền máy chủ hay phát hành.

## Sources

[1] https://drive.google.com/file/d/1HGLz5wK0z2VX_-eO0plV3nGpO0b8uYTu/view?usp=drivesdk — Megaplex-4100 Installation and Operation Manual
[2] https://drive.google.com/file/d/1dKvCUwt6hZl8pOl3Vd5vZm1pNCcGAd5t/view?usp=drivesdk — CDM-570A / CDM-570AL 70/140 MHz Satellite Modem Manual
[3] https://drive.google.com/file/d/1cquBjxCUfscnzSRnKb_C3bsCCg0LszZN/view?usp=drivesdk — CEL-230 Universal Satellite Router General Description and Installation Guide, Document Release 3.8

SHA-256 của PDF đối chiếu, cùng thứ tự:

```
b494072488f32d3cb79c7fd1b8687864682ac22d1442c29ddfdb2bac126d9cb6
35f724b8591825059046a49e8d2476a2355c2a210e9aa157c9d34ded4feb1ef7
9159a0ee984412ee0a894338145a4c744b0a7919b40cdc25d8aca57f3c5017da
```
