# VSAT TST · Nguồn hình ảnh / Asset log

## GEO / TP. Hồ Chí Minh ↔ Song Tử Tây – Trường Sa Lớn

Theo bản mẫu `vsat-2d-demo.html` do chủ dự án gửi và `Prompt-mau-mo-phong-VSAT-dien-anh.md`, dùng nguyên lớp nền JPEG 1920×1080 của bản mẫu (SHA-256 `48225dae0507468ebc39a2edc3f84a66865e525f81f585de4590f8504ab48ba3`). Không sử dụng JavaScript của mẫu, mô hình số đo trong mẫu hay tải tài nguyên bên ngoài khi chạy. Không gán tác giả/model tạo ảnh cho lớp nền đã có. Lớp GEO dùng đúng nền điện ảnh 2D đã duyệt. Các ảnh tham khảo khác không được đóng gói hoặc dùng thay nền này.

Bốn mốc gắn cố định vào hệ tọa độ ảnh. Hai đảo là hai nhánh minh họa cùng cấu hình TST, không cộng đôi lưu lượng. Vệt sáng, khe TDMA, mưa và cảnh báo phụ thuộc trạng thái mô phỏng. Cửa sổ tốc độ chỉ co giãn thời gian hiển thị. Mốc tham chiếu không phải tọa độ trạm thực. Thanh mưa/độ lệch chỉ có trong thực hành tự do; nhấp nhãn địa lý không tự ghi nhận bước kiểm tra thiết bị.

Mốc TP. Hồ Chí Minh đã hiệu chỉnh theo đầu mũi tên đỏ của chủ dự án: `(47.14%, 77.25%)` trên **toàn bộ nền**, không phải khung cắt của điện thoại. Tâm trạm, đầu tia và gói tin dùng chung mốc này. Thay đổi kích thước chỉ đổi tỉ lệ và phần ảnh nhìn thấy.

## Tủ máy và thiết bị ngoài trời / Equipment references

Đối chiếu MP4100 PDF 41–42 (fig024/025), CDM PDF 40–41 (fig021/022), CEL-230 PDF 10 và 9 (fig008/007), LPOD PDF 19 (fig010), CEL TDM/TDMA PDF 1 (fig001). Số fig là mã ảnh trong bộ OCR, không phải số hình in. Không phân phối ảnh gốc, bảng ghép hoặc PDF trong ứng dụng.

Bảng tham chiếu dùng để thử hai phương án với `gpt-image-2.6`:

- Tủ máy nhìn trước, sau và bên; bề mặt mặt máy khi tắt đèn, anten, feed, cánh tản nhiệt, BUC và LNB. SHA-256 `3b5076c77124cb3b82a364ae2bef9d1bea2b7e065a7a69e753fd188ccdb7bcb4`. Chỉ tham khảo tỷ lệ và vật liệu. Loại bỏ phím, khe, đèn và đầu nối suy diễn. Các điều khiển và trạng thái được dựng riêng, không dán ảnh tĩnh lên mặt máy.
- Hai trạng thái trời quang và mưa, SHA-256 `11f127ce0776a4af7fd13e9c794fa783259f858818e270372e671c86548aea10`. Không sử dụng trong bản nghiệm thu. Dùng nền do chủ dự án cung cấp và hiệu ứng theo trạng thái đường truyền.

Không dùng ảnh tạo sinh để suy ra thông số, nhãn, đấu nối hoặc quy trình vận hành. Xem [đối chiếu nguồn](vsat-fidelity-audit.md) và [giới hạn mô phỏng tủ máy](vsat-rack.md).
