# TR7750 · Sơ đồ khối TST

`/simulator/software/vhf/block-diagram` mở trực tiếp sơ đồ. Trong một lượt hiện có, dùng **Sơ đồ khối** để giữ trạng thái. Chọn khối để xem giá trị, tài liệu, báo động liên quan và vị trí tương ứng. Khi có quyền, mở tủ, mặt sau hoặc ứng dụng liên quan. Không sửa tham số và không ACK trên sơ đồ; xem khối không thay được thao tác đọc BITE tại máy. Tại mặt trước trong chế độ tự do, **Theo dõi tín hiệu** dùng cùng dữ liệu với tuyến Phát; không giữ PTT khi đổi màn hình.

| Tuyến | Căn cứ Jotron 7000 Series 1300848 Rev. 21 (trang PDF) | Quy ước mô hình TST |
|---|---|---|
| Thu | 39–42, 76, 204–207, 226 | Anten riêng hoặc qua RECEIVER BNC. Phân biệt tín hiệu, cổng SQ và ngõ âm thực sự có tiếng. Không hiện RSSI đo khi không có tín hiệu. |
| Phát | 28–32, 59, 64–65, 177–181, 223–224 | Nguồn Mic/Line/VoIP khác với thao tác key. PA có thể có sóng mang dù mất âm vào. |
| Nguồn | 17, 26, 32–33, 42–43, 47–49 | PSU cấp TA; RA có AC/DC riêng. Rút DC OUTPUT không tự tắt PSU hay máy thu. |
| Giám sát | 30, 58, 108, 192–193, 217–221 | REM1 ↔ TX REM, AddressOut1 = 101 và 9600 bit/s. LED theo đúng alarm của máy đang bật; không tính cảnh báo nhẹ thành AL. |
| Ứng dụng | 121–125, 151–152, 191 | SNMPv1 → RCMS, TCP → MDT độc lập theo cấu hình và đường mạng. |
| Thoại IP | 90–96, 145–147 | Trạng thái phiên SIP không thay thế kiểm tra RTP. REC là luồng mô phỏng, không phải ghi âm trình duyệt. |
| Âm tần | 50, 75–80, 204–205 | Cáp trực tiếp RX REM ↔ TX RX; REM2 là nhánh hai dây. Tách Line và VoIP. |
| Điều khiển | 57–58, 67–76, 80–85 | Phân biệt cáp TRX và TRxIP, tín hiệu mute, Alarm/Select và dự phòng. ACU3 chỉ biểu diễn logic chuyển chọn, không có đài thứ hai. |

Các mũi tên chỉ hướng xử lý chức năng, không phải sơ đồ chân hoặc mạch RF. Khoảng ngăn có vạch giữa hai nhóm không phải dây. Xanh lam: sẵn sàng; xanh ngọc: hoạt động; nét đứt: mất đường; vàng: chờ; đỏ: báo động. Phần cứng và cây tham số tham khảo [rack](vhf-rack.md), [ứng dụng từ xa](vhf-remote.md) và [giới hạn mô hình](vhf-jotron-tr7750-fidelity-audit.md).
