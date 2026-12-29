# VSAT TST — Comtech Telnet

Chọn LPOD hoặc CDM-570AL → Telnet → Điều khiển. Đây là phiên mô phỏng cục bộ, không mở cổng, không đăng nhập bằng tài khoản thật. Không nhập mật khẩu. **Enter** gửi một dòng, **↑/↓** gọi lại lệnh hợp lệ, **Esc** xóa dòng hoặc hủy xác nhận, **Q** thoát. Chỉ giữ 32 cặp lệnh/trả lời trong bộ nhớ giao diện; sự kiện mô phỏng chỉ chứa thao tác có kiểu. Không hỗ trợ shell, GET/SET/SHOW hay CLI của bộ xử lý IP tùy chọn.

## Khung lệnh

- MN-LPOD Rev.10 §4.4, §5.1.4 (PDF 70–71, 106–109); MN-CDM570A Rev.1 §7.3, §8.4 (PDF 172–173, 241–244). Nhập `<địa_chỉ/MÃ?` hoặc `<địa_chỉ/MÃ=giá_trị`, không thêm `>` hay dấu cách. Enter thay CR; phản hồi kết thúc CRLF, CR trong RCS/RUS xuống dòng. Địa chỉ cả hai mặc định 1. Cho phép 1–4 chữ số, phản hồi đệm đủ 4 chữ số. CDM nhận thêm địa chỉ 0 của ví dụ HyperTerminal PDF 173. LPOD theo SPA, không phát quảng bá. Sai đích không có phản hồi. LPOD nhận cả chữ thường, CDM chỉ chữ hoa.
- Ví dụ: `<1/MUT=1` → `>0001/MUT=` (ACK **không lặp đối số**, ưu tiên §5.1.4.5 so với ví dụ không nhất quán trang 124). `<0001/MUT?` → `>0001/MUT=1`. `<1/TXO=0` → `>0001/TXO=`. `<1/TFQ?` → `>0001/TFQ=1200.0000` ở cấu hình TST ban đầu.
- `?` sai đối số hoặc chiều thao tác; `!` mã không hỗ trợ trong mô hình; `*` sai chế độ. LPOD `#` mô phỏng bận với hai lệnh ATT/AOF/REF cách nhau dưới 100 ms (§5.1.4.5); đợi rồi gửi lại. CDM `#` dành cho Local; TST chỉ mở phiên Remote. Thông báo `[TST]` là phản hồi giao diện, không phải chuỗi hãng. Lỗi quyền, từ chối của engine hoặc không có sự kiện khớp không được tính là ACK.

## LPOD PS1-25C

MN-LPOD §5.2, PDF 111–112, 121–125, 127–128, 131–133, 135–136:

- Đọc/ghi MUT, AMP, AFR, AUX, XRM (`0`/`1`); ATT, AOF (`00.00`–`20.00`, bước `0.25` dB); LPT (`xx.xx`); OFM (`0`–`5`); REF (`000`–`255`); SPA (`0001`–`9999`, ACK theo địa chỉ cũ); SFA (`01`–`15`); SBR (`2400`, `4800`, `9600`, `19K2`, `38K4`; truy vấn trả số baud 5 chữ số theo ví dụ). AMP, MUT, ATT dùng chung đường RF; các tùy chọn chỉ lưu không tạo tín hiệu phần cứng. TST dùng MUT=2 khi quá nhiệt hoặc lỗi dòng BUC, không suy ra từ riêng cờ cho phép AUX.
- `TMP?` nhiệt độ tản nhiệt có dấu; `RCS?`, `RUS?` nhiều dòng. TST quản lý nhánh đang chạy của cặp dự phòng TX (`ONL?`/`RED?`=1, `ESW?`=1), không mô phỏng chuẩn ngoài (`XRF=N/A`). `RBT=1` phải xác nhận, mất thay đổi chưa lưu và kết thúc phiên khi máy khởi động lại.

## CDM-570AL

MN-CDM570A §8.5, PDF 245, 249–259, 279, 290. TST dùng L-band CMO=1:

- `TFQ`, `RFQ` (`0950.0000`–`2250.0000` MHz), `TXO` và `AUP` (chỉ `0`/`1`), `TPL` (`00.0`–`40.0`, ngầm dấu âm dBm, không ghi khi AUPC bật), `TCK` (`0`–`2`), `TXA` (`0`–`5`).
- TST dùng chung hai chiều: `TDR/RDR` (`xxxxx.xxx` kbps), `TSR/RSR` (`xxxx.xxx` ksps), `TMD/RMD` (`0`–`5`), `TCR/RCR` (`2`–`5`). Chỉ áp dụng tập giá trị của engine, không mô phỏng đầy đủ ma trận loại FEC và giấy phép phần cứng.
- `EBN?` trả `99.9` khi mất khóa; `RSL?` theo mã so sánh và độ lớn dBm; `LPC?` phản ánh nguồn/điện áp LNB; `CMO?` chỉ đọc. Không lấy nhiệt độ LPOD làm nhiệt độ modem.

Cả hai đích cố định `LRS?`=3 (LPOD Serial+Ethernet, CDM Ethernet). `LRS=3` xác minh chế độ đã bật, không cấp quyền hay chuyển chế độ. `LRS=3` và các truy vấn cố định `LRS?`, `ONL?`, `RED?`, `ESW?`, `CMO?` chỉ trả lời cục bộ. `RCS?` và `RUS?` ghi nhận trường cụ thể được đọc (Mute và Remote Address), không thay bước kiểm tra toàn thiết bị. Không giả lập toàn bộ firmware, số sê-ri, dữ liệu đăng nhập hoặc chuyển tiếp lệnh đến máy thật.
