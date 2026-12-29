# Jotron TR7750 • Đối chiếu mô phỏng VHF

Phạm vi: TST, AM, hai anten, RA-7203 + TA-7650 + PSU-7006. Không phải sản phẩm của Jotron, không phát RF, không kết nối máy thật, không dùng để phê chuẩn tham số đài.

Nguồn: Jotron 7000 Series VHF & UHF Operator, Installation and Technical Manual, **1300848 Rev. 21**, 233 trang, SHA-256 `9d521bb0058dba4c56507c7ea2ca1e666f26a4ea1819afdb98346a5dafd97690`. Số trang dưới đây là trang PDF. Đối chiếu trực tiếp PDF thay vì nội dung nhận dạng ở trang 223, 224 và 226: OCR bỏ sót chữ trong hình. PDF, OCR, ảnh cắt, dữ liệu trạm và thông tin đăng nhập không nằm trong bộ tài sản web.

| Chức năng | Căn cứ | Quyết định |
|---|---|---|
| Rack | §1.5 tr.17; §3.1, 3.3, 3.5 tr.28, 39, 47–48 | RX, TX, PSU; RX có nguồn độc lập. Chỉ AC và ON là đèn PSU. |
| Kênh, tần số | §2.1 tr.20; §11.1.1 bảng 78 tr.165; tr.166–167, 195–196 | Bảng thông số ghi 99, thao tác Recall/Store mô tả tới 100: TST áp dụng CH 01–100. Dùng designator thay vì suy từ sóng mang; 136.975 là mốc 25 kHz, 136.990 là designator 8.33 kHz. Danh sách huấn luyện không đại diện cho kênh đang cấp phép. |
| Công suất, điều chế, PTT | §2.2 tr.22, §3.1 tr.29–31, §11.2.4 tr.175–181 | TA-7650 AM 30.0–47.0 dBm bước 0.1; low 30–41 dBm bước 1; SWR khoảng 3:1. Nguồn audio không đồng nghĩa với nguồn key. TX timeout 0 tắt hoặc 5–900 s bước 5. |
| Squelch, mute | §3.3 tr.40–41; §8.5 tr.141–143; §11.3.4 tr.205–207 | RSSI và S/N, OR hoặc AND. Mốc mặc định 20 dBµV và 12 dB. Không lấy mức âm thanh phát ra trình duyệt làm phép đo. |
| Mặt sau TX | §3.2 tr.32–38 | N, BNC, DC, LAN1/2, AUX, REM, RX. Mặc định hai anten riêng, BNC RECEIVER chỉ để xem; khi dùng chung anten, BNC đóng/cắt cùng tuyến RX ANTENNA. |
| Mặt sau RX | §3.4 tr.42–46 | N, AC/DC, LAN1/2, AUX, REM. Giắc headset vật lý ở mặt trước. |
| Mặt sau PSU | §3.5–3.6 tr.47–50 | PSU-7006 dùng nguồn dự phòng trực tiếp; 7007 có chuyển đổi DC/DC. Hình 11 in 28.5VDC Output; không phải số đo: tr.49 mô tả +27 V; dùng +28 V theo thông số ở bảng 10–11 tr.26 và BITE tr.193. |
| Liên kết | §3.6.4 tr.50, §5.1.1 tr.76, bảng 85 tr.193 | TST kiểm theo tuyến và lưu từng đầu cáp: Cáp TX RX ↔ RX REM trực tiếp (phương án thứ nhất tr.76). Dùng TX REM ↔ PSU REM1 cho BITE, AddressOut1 = 101, 9.600 bit/s theo chú thích 1 tr.193. REM2 đi đến giao diện thoại xa qua mạch nối thẳng tr.50. Rút REM2 không cắt giám sát PSU. Không chọn cách đi vòng qua PSU ở Hình 25 vì hai cổng đó đã dành cho giám sát và thoại xa. LAN1, LAN2, AUX tách nhánh TX/RX; tiêu chí khôi phục tuyến gộp yêu cầu cả hai nhánh. Nhật ký cũ không có trường `end` vẫn thao tác theo tuyến. Các chân xem nhanh theo bảng 15–26; không phải hướng dẫn đấu điện. |
| Sơ đồ khối | §5 tr.75–86, §6 tr.90–107, §9 tr.145–152 | Sơ đồ chức năng, không phải mạch RF/DSP. Các nhánh RX, TX, nguồn, quản lý, thoại, báo động phản ánh cùng snapshot; lời giải không tham gia tính tín hiệu. |
| RRC/VCS, RCMS/MDT | §6.4 tr.94, §7 tr.108–125, §9.3, 9.5, 9.6 tr.145–152 | Mô phỏng chức năng. Không triển khai giao thức dây, OID, luồng RTP thật hay sao chép từng pixel ứng dụng hãng. |
| BITE | §12 tr.221–226, Hình 85–89 | Tách báo động và nguyên nhân vật lý. Đối chiếu PA, bộ điều chế, nguồn RX, RF RX và báo động ngoài/cưỡng bức với hình gốc. |
| Âm thanh | Tr.29 bảng 14, tr.31, 41, 55, 58, 177, 205–206 | **Training-model**: tín hiệu nghe thử 620 Hz, sidetone tham chiếu 850 Hz hoặc Modgen, nhiễu tổng hợp, gain số giới hạn. Không mô phỏng áp suất âm, giải điều chế RF hay tiếng beep của hãng. Nghe micro cục bộ khi cho phép; ghi riêng theo thao tác, tối đa 30 giây, không gửi máy chủ. |

## Phân loại và giới hạn

- **Manual-backed**: thông số, giới hạn, nút và quan hệ được công bố ở đúng model. Xem metadata từng trường trong module và các ghi chú kỹ thuật cùng thư mục.
- **Training-model**: tần số mẫu, môi trường RF, nguồn lỗi, thời gian hoặc quy tắc chưa nêu trong manual, tuyến gộp, giao diện vận hành từ xa và đích chấm. Không coi công thức huấn luyện là đặc tuyến của hãng.
- **Stored-only**: trường được lưu nhưng không làm thay đổi số đo hoặc trạng thái nếu chưa có mô hình. Không suy diễn tác dụng từ tên nhãn.
- Không tuyên bố hỗ trợ tùy chọn UHF/FM/VDL2, ACU3/hybrid đầy đủ, voting/climax, máy ghi ED-137 thực hay tác động vào hệ thống hàng không. Mất/khôi phục kết nối là trạng thái nội bộ.

## Kiểm tra trước khi mở cho học viên

1. Cùng một lượt, thử tháo AC PSU, kiểm tra RX vẫn dùng nguồn riêng và đo lại TX ở sơ đồ. Tháo cả hai LAN, kiểm tra điều khiển từ xa và PTT tại chỗ. Kiểm tra BITE khi SWR cao trong lúc phát, sau đó nhả phím.
2. So sánh tần số và băng thông sau Recall/Store, đổi quyền và kiểm tra hành vi hết thời gian. Kiểm tra từ chối micro, nhả phím ngoài vùng bấm, không phát âm thanh khi mới mở.
3. Dùng PostgreSQL cô lập cho migration mới; lưu nháp, phân phối có chủ đích và chấm từ lượt làm, kiểm tra từ chối minh chứng lẫn phiên. Không dùng dữ liệu thi thật.
4. Máy tính 1440×1000, điện thoại 390×844 và 320×568. Lưu riêng kết quả theo bản mã kiểm thử; không gộp kết quả build với deploy.
