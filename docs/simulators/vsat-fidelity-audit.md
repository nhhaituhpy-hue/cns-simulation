# VSAT TST · Fidelity audit / Đối chiếu mô hình

Giữ `vsat`, `/simulator/software/vsat`, `/simulator/software/vsat/block-diagram`, `/authoring/vsat`, `/review/vsat`. Trạm TST không kết nối thiết bị, không gửi SNMP/Telnet/HTTP đến thiết bị, không có sóng RF thật. Dùng địa chỉ tài liệu, không dùng hồ sơ đài. Các hiệu ứng không phải chỉ dẫn an toàn tại hiện trường.

## Nguồn và quyết định

- Số trang là trang PDF từ 1. MP4100 v2.0 tr.41–42, 125–132, CDM-570A/L tr.35, 40–41, 103–104, LPOD Rev.10 tr.19–21, CEL-230 v3.8 tr.7–10: nhận diện khối và luồng. Chọn CDM-570AL L-band phía BUC; không đấu bản 70/140 MHz trực tiếp vào tuyến L-band. Nhãn A/AL mô tả họ thiết bị.
- UHP training tr.10–12, 19; CEL TDM/TDMA v3.8 tr.14–18, 28–30, 34: cấp khe, chức năng trạm, pointing và thống kê. RADview EMS 3.30 tr.19, 153, 529: phân biệt quản lý với truyền tải. Các web, menu và NMS mô phỏng chức năng, không phải bản sao chính thức hoặc giao diện đủ mọi tùy chọn hãng.
- Mỗi trường trong `engine-catalog.ts` có khóa, kiểu/giá trị, ràng buộc và phân loại. `manual-backed`: chức năng hoặc miền được đối chiếu, không xác nhận cấu hình mặc định của đài. `training-model`: quy ước TST. `stored-only`: lưu lựa chọn, không suy ra đặc tính firmware. Xem tài liệu engine, rack, remote và training cùng thư mục. [Nhật ký ảnh](vsat-assets.md).
- Màn hình GEO 2D và sơ đồ khối đọc cùng trạng thái. TX qua BUC, RX qua LNB. SCPC qua MP4100/CDM; TDM từ hub, TDMA từ CEL theo khe. Hình địa lý dùng hai nhánh minh họa của một cấu hình TST; khi học Mesh, sơ đồ khối chỉ rõ đầu xa thay hub. Mỗi lần đổi tuyến ở chế độ tự do bắt đầu lại trạm. Bài đã cấp cố định tuyến.
- Hình nền, vị trí tương đối, ánh sáng, số vệt và thời gian hiển thị là `training-model`. Không có tọa độ đài thật. Chỉ gói tin chạy trên các tia cố định. Tốc độ, tạm dừng, từng bước và **Chế độ 2D nhẹ · Giảm hiệu ứng khi máy yếu** không đổi đồng hồ chấm bài. Khi hệ điều hành yêu cầu giảm chuyển động, GEO tự dừng và giảm hiệu ứng. Chọn khối bằng chuột, cảm ứng hoặc danh sách bàn phím. Cảnh báo NMS dẫn tới đúng khối, không tự tính là đã kiểm tra.

## Operator quick start

Choose SCPC or TDM/TDMA. Use the GEO view to explore the link between the mainland and the two islands. Choose Light 2D mode for slower devices. Open the block diagram to follow the signal or inspect a device. The rack, cabling, management windows and link instruments use the same station state. Playback speed does not change assessment time. Do not use these training presets to configure a live terminal.
