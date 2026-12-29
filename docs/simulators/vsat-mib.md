# VSAT TST · SNMP MIB Browser

Chọn **SNMP** trên LPOD hoặc CDM-570AL, chọn đối tượng bằng chuột hoặc Tab và phím mũi tên. Chọn **GET** để ghi số đọc tại thời điểm đó. **SET** gửi giá trị mới cho engine; xem phản hồi của thiết bị và đọc lại bằng GET. Chọn một dòng trong cây không tự gửi lệnh. Lịch sử giữ tối đa 12 yêu cầu gần nhất trong cửa sổ hiện tại, không phải nhật ký trap hay bằng chứng ghi thành công.

## Phần đối chiếu được

- **MN-LPOD Rev. 10**, §4.2–4.3.3 (PDF 66–69, trang in 4–2 đến 4–5): SNMPv1/v2c, gốc `FW-0000291x.mib`, quản lý `FW-0000289x.mib`, trap v1 `FW-0000290x.mib`. Bảng thông báo gồm Authentication Failure và 24 lỗi LPOD; ví dụ `lpodTemperatureStatus` là thông báo v2 `1.3.6.1.4.1.6247.48.1.3.1.15`, không phải biến nhiệt độ.
- **MN-CDM570A Rev. 1**, §7.1.1–7.2.5 (PDF 168–172, trang in 7–2 đến 7–6): gốc `FW10874-2x.mib`, quản lý bản L-band `FW-0020761x.mib`, trap v1 `FW-0020763x.mib`; MIB BUC/LNB qua modem là bộ riêng `FW10874-6x.mib`, `FW10874-7x.mib`, không thay thế MIB LPOD. Ba thông báo chuẩn và bốn nhóm cảnh báo modem giữ tên theo bảng, kể cả tiền tố `cdm570a`.
- `comtechEFData` (`1.3.6.1.4.1.6247`) là MODULE-IDENTITY, không phải biến. Cây hiển thị riêng OID thông báo v2 và số trap v1 như in trong từng manual, không dùng số trap như OID hoặc chỉ số mã hóa gói mạng. Đây là danh mục tham khảo; không giả lập phát/thu trap, không suy cảnh báo từ việc chọn OID.
- **Chỉ CDM**: §7.2.4 xác nhận nhóm System của MIB-II. [RFC 1213, tr. 13–14](https://www.rfc-editor.org/rfc/rfc1213#page-13) định nghĩa `sysDescr` là DisplayString chỉ đọc; [RFC 1157 §3.2.6.3](https://www.rfc-editor.org/rfc/rfc1157#section-3.2.6.3) ghi rõ instance `1.3.6.1.2.1.1.1.0`. Giá trị `CDM-570AL TST` là mô tả máy mô phỏng; GET chỉ đọc mô tả tĩnh tại chỗ, không ghi minh chứng kiểm tra `cdm`.

## Phần quy ước TST

Chưa xác minh được tệp MIB quản lý riêng đúng phiên bản M&C. Không suy OID, kiểu ASN.1 hoặc quyền hãng từ lệnh Telnet, màn hình HTTP hay tên thông báo. Các ký hiệu `TST.*` không thuộc cây OID của hãng. Đây là giao diện NMS huấn luyện, không tái tạo phần mềm của bên thứ ba.

| Máy | Chỉ GET (snapshot) | GET và SET theo quyền TST |
| --- | --- | --- |
| LPOD | `current`, `temperature` | `amp`, `attenuation`, `mute` |
| CDM-570AL (SCPC) | `ebNo`, `lock`, `rxLevel`, `esNo`, `cn`, `margin` | `carrier`, `txPower`, `txFreq`, `rxFreq`, `aupc` |

`TST.mute` chỉ ghi yêu cầu khóa phát phần mềm. GET phân biệt yêu cầu đó với khóa bảo vệ phần cứng do nhiệt độ hoặc dòng điện. Các yêu cầu `TST.*` chỉ báo thành công khi có sự kiện engine khớp được chấp nhận; hết số sự kiện của bài thì khóa GET/SET.

Giới hạn theo catalog engine, không phải miền giá trị MIB đã xác minh. LPOD PDF 82–83, Hình 4-6: bật/tắt khuếch đại và Mute độc lập, suy hao 0–20 dB bước 0,25 dB. CDM PDF 43, 48, 251, 257: AUPC, mức phát và tần số TX/RX. AUPC là mô hình TST, không mô phỏng đầy đủ EDMAC. Không mở nhóm chỉnh sửa có ràng buộc trình tự FEC → điều chế/giải điều chế → tỷ lệ mã → tốc độ dữ liệu (§7.2.5).

Chỉ hoạt động trong phiên quản lý hợp lệ, không kết nối mạng, không nhập chuỗi xác thực hay lệnh tự do. `inspect` và `set` dùng `source: 'snmp'` và khóa engine, không dùng OID làm lệnh. Quyền xem cho phép đọc; ghi cần quyền điều khiển, không bị khóa và đúng danh sách cho phép của kịch bản. Không mở tham số của giảng viên hoặc ghi trực tiếp số đo.

Kiểm tra riêng: `node_modules/.bin/vitest run --maxWorkers=1 tests/vsat/mib-browser.test.tsx`. Trong `region` **MIB Browser**, chọn `radio` **TST.attenuation**, `spinbutton`, nút **SET**, **GET**, xem `log`; chọn `radio` **lpodTemperatureStatus** để đối chiếu thông báo không có nút GET/SET. Trên CDM thử **sysDescr.0** và **cdm570aRxTrafficAlarm**.
