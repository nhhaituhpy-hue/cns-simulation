# LPOD PS1-25C · cấu hình TST

Nguồn: **MN-LPOD Revision 10**, §4.5.4.3.1, Hình 4-6 (PDF 82–83) và chương 5 (PDF 101–136). Số trang dưới đây tính từ đầu PDF. Bảng mô tả giá trị trong engine, không phải danh sách lệnh đã triển khai trong từng giao diện. Không kết nối máy thật.

| Khóa `buc` | Kiểu và miền giá trị | Ban đầu TST | Lệnh · PDF |
|---|---|---|---|
| `remoteAddress` | số nguyên 1–9999 | 1 | SPA · 133 |
| `baudRate` | số 2400, 4800, 9600, 19200, 38400 | 9600 | SBR · 132 |
| `amp` | boolean On/Off | true | AMP · 111 |
| `attenuation` | số 0–20 dB, bước 0,25 | 0 | ATT · 112 |
| `attOffset` | số 0–20 dB, bước 0,25 | 0 | AOF · 111 |
| `autoRecovery` | boolean Automatic/Manual | true | AFR · 111 |
| `mute` | boolean Enabled/Disabled | false | MUT · 102, 124 |
| `auxMute` | boolean Enabled/Disabled | false | AUX · 102, 112 |
| `offlineMute` | chuỗi theo mã 0–5: `Disabled`, `Enabled`, `MuteRx`, `MuteTx`, `MuteRx+LNB`, `MuteTx+LNB` | Disabled | OFM · 83, 125 |
| `refAdjust` | số nguyên 0–255 | 87 | REF · 128 |
| `extRefMute` | boolean Enabled/Disabled | false | XRM · 136 |
| `lowForward` | số 0–99,99 dBm, bước 0,01 theo định dạng `xx.xx` | 0 | LPT · 121; MSK · 124 |
| `fskAddress` | số nguyên 1–15 | 1 | SFA · 132 |

## Mức mô phỏng

- **Theo manual**: để phát cần AMP On và MUT Disabled (PDF 102). AMP Off ngắt tầng RF, không ngắt nguồn quản lý, không ghi đè MUT và không ngắt LNB. ATT vẫn áp dụng trên đường phát. Mặc định hãng AMP Off, ATT 10 dB, MUT Enabled khác với tuyến TST đang khai thác; giữ nguyên điểm xuất phát của các bài cũ.
- **Quy ước TST**: `lpodMuteState(state)` trả 0 khi không khóa, 1 khi khóa bằng phần mềm, 2 khi bảo vệ phần cứng đang chặn (quá 90 °C, `bucHot` hoặc `bucCurrent`). Mã 2 chỉ đọc, ưu tiên hơn lệnh người dùng và không chứng minh đã thao tác Mute. Không suy ra mute từ việc mất drive hay AMP Off. Khi ngắt tầng RF, chỉ báo dòng tầng công suất và đầu ra về 0; không phải số đo dòng toàn máy hoặc đang phát ở 0 dBm. Bù đường xuống TDM của trạm đối diện không bị cắt theo AMP cục bộ. Xem [mô hình tuyến](vsat-engine.md).
- **Chỉ lưu trong engine RF**: các khóa còn lại trong bảng. Không có bù theo từng máy dự phòng, chân rời J6, phản hồi chuẩn ngoài, DAC vật lý, lỗi riêng thuộc AFR hay bus nối tiếp/FSK. Không dùng cờ AUX/XRM như một tín hiệu phần cứng, không suy ra điện áp từ REF. LPT 00.00 vô hiệu hóa ngưỡng; mặc định MSK che cảnh báo này. Giới hạn `xx.xx` là khuôn dạng bản tin, không phải dải đo đã hiệu chuẩn. Không đổi tiêu chí công suất tối thiểu của tuyến TST theo LPT.

## Lưu và chấm

`set` thay giá trị chạy. `save` theo máy ghi vào `stored`; `restore` hoặc khởi động lại nạp bản đã lưu. Vẫn dùng phiên điều khiển và danh sách `allowed` của từng bài. Bật AMP được kiểm tra thứ tự và an toàn phát; không tự cấp quyền, sinh sự kiện kiểm tra hay thay bằng chứng phần mềm bằng trạng thái bảo vệ. Payload v1 vẫn chỉ chứa `runId`, `scenarioId`, `events`, `now`. Khi phát lại, `initial` bổ sung giá trị TST cho khóa vắng mặt.

Kiểm tra tập trung: `node_modules/.bin/vitest run --maxWorkers=1 tests/vsat/lpod-engine.test.ts`.
