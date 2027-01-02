# Hệ thống kiểm tra mô phỏng CNS (CNS Simulation Lab)

Ứng dụng web phục vụ xây dựng kịch bản, thực hành chẩn đoán sự cố kỹ thuật và sát hạch/đánh giá kỹ thuật viên trên các nhóm thiết bị bảo đảm hoạt động bay (CNS): **VOR**, **DME**, **ADS-B**, **VHF** và **VSAT**.

## Bàn giao hiện trạng sự cố — đào tạo CNS

- Phân biệt bài chẩn đoán với bài luyện thao tác/bảo dưỡng chủ động: chỉ bài nhận ca sau tác động bảo vệ mới dựng sẵn kết quả chuyển máy. Không thay thời gian bảo vệ chung để tua nhanh. Trước khi thêm bài, kiểm manual đúng đời, HDCV/trạm, mốc tiếp nhận, đèn hiện hành, cảnh báo giữ, nhật ký, phép kiểm loại trừ và bằng chứng phục hồi. Không dùng mã khối trong tên/mô tả giao học viên; nhãn thư viện giám khảo, đáp án và hướng dẫn tự chọn tách khỏi màn máy. Không tự viết lại dữ liệu đã công bố.
- DVOR 1150A: TM Rev. E §3.6.7.3.2–5, §3.6.8.2.3 (PDF 137–140, 165), §3.6.8.6.2 (177), §6.4.23 (215), HDCV PDF 27–28. RMS ghi chuyển trạng thái riêng từng lượt; Fault History có mốc trước và khi báo động theo engine. Mẫu CSB v3 kiểm tra lịch sử lúc TX2 phát, đo Carrier TX1 ở tải rồi cô lập trước khi thay và hiệu chỉnh. 100 W, 80%, −40° và +33° là quy ước TST, không phải giới hạn hãng. Vẫn đọc đúng hợp đồng v1/v2 đã cấp. Bài chỉ mô phỏng các bước có trên phần mềm, không thay cho thủ tục tại trạm, NOTAM, cắt điện, ESD hay sao lưu cấu hình thật. Chẩn đoán mô phỏng dựa tín hiệu huấn luyện/đo kiểm, không dùng kết luận của giám khảo làm kết quả máy. Không suy ra điện áp lỗi cụ thể khi tài liệu không cho trị số.
- DVOR 1150 Rev. K §6.2.8, §3.4.2.11.2.3–5, PDF 226: Remote/Auto mở sau bảo vệ, Main độc lập anten, thử lệch azimuth +5° đưa nhánh thử về Load. Không điền PreAlarm khi thiếu mẫu trước sự cố. DME 1119A Rev. M §2.3.2.10.9, §3.6.9.3: tách lịch sử từng bài, xử lý theo thời gian và cùng nguồn cảnh báo trong cấu hình hai máy dự phòng nóng. Bài Local hoặc Bypass có chủ đích vẫn cho thao tác.
- DVOR 220 TM PDF 116–117, 242, 346–349; DME 310/320 TM PDF 70–71, 183, 215–216, 240–243: lưu sự kiện trước bàn giao tại LMI, không chép sang lịch sử phiên PMDT vừa kết nối. Auto dùng đúng cơ chế chuyển/ngắt của model, không tính lệnh bảo vệ là thao tác học viên. Không dùng tên đề làm log máy.
- Jotron Rev.21 tr.30, 151, 175, 192, 222–223: mẫu standby mới tiếp nhận sau chuyển; giữ lịch sử trước nhận ca, không đưa SWR cũ thành số đo trực tiếp khi 0 W. CDM-570A/AL tr.145–146, LPOD tr.91, RADview tr.531, 542: tách xác nhận ở quản lý khỏi máy, giữ chuyển trạng thái Demod Lock (tối đa 255 bản ghi). Không mô phỏng trọn các nhật ký hãng.
- ADS-B: File ADS-B.docx, mục kiểm tra trạng thái máy thu, và COMSOFT Hardware and Installation Guide v1.5 PDF 9, 12. Ưu tiên eventLog đã cấp; khi không có thì chỉ phản ánh dấu hiệu của snapshot, không suy ra quá nhiệt hoặc trap từ màu cam, không tạo chuỗi thời gian cách nhau 17 giây. Đây không phải bản sao giao thức hay xác nhận nguyên văn mọi thông báo QCMS.

## DME 320 — đối chiếu phục hồi công suất

- Mẫu Low Power dùng tiêu chí huấn luyện `requireMainPowerRecovery`: máy chính của đề phát 100% trên anten, đúng công suất trạm đã giao, kiểm tra số đo thật của mô phỏng, chế độ dự phòng, giới hạn, phân loại, thời gian và voting, hai MON Auto. Đây là đích bài tập, không phải quy định 100% cho mọi trạm. Không tự đổi đề đã lưu chưa có cờ này, không tính lại kết quả đã đóng.
- Khi yêu cầu kênh Normal hoặc hết Primary, kiểm cả số đo dựng lại theo giới hạn của đề. Không dùng giới hạn vừa chỉnh hoặc chuyển Hot → Cold để bỏ qua kênh. Giữ thao tác Setup/Apply trên PMDT; bỏ Bypass là bước riêng sau khắc phục. Đối chiếu 310/320 DME Tech Manual PDF 183, 215–216 (Hình 4-93, Bảng 4-21); PMDT Cam Ranh tr. 6.
- Khi nộp toàn phiên hoặc hết giờ, chỉ chốt lại nháp DME 320 đang mở. Xem lại và nhận xét bài thi đã đóng dùng kết luận máy chủ đã lưu; nếu thiếu hoặc sai định dạng thì báo chưa xác minh, không chấm lại theo tiêu chí mới. Không chỉnh điểm giám khảo. Kiểm PostgreSQL cô lập cho cả hai đường kết thúc phiên.
- Đối chứng PMDT và hàm chấm bằng `tests/dme320/scenario.test.ts` (nới ngưỡng khi 400 W, 90%, sai tuyến, đổi trạm, số đo cũ, Bypass, TX2 và ca đạt). Kiểm kèm `tests/components/guide-mopiens-dme320.test.ts`, `tests/components/guided-model.test.ts`.

## Kịch bản — tải theo thiết bị

- Danh sách PMDT và nguồn ADS-B sử dụng `GET /api/scenario-parameters?moduleId=…`. Lọc theo thiết bị và quyền trước khi đọc JSON; giữ GET không lọc cho tab cũ và GET theo `id` cho chi tiết. Khi tải lỗi, dùng **Thử lại**, không coi là danh sách trống hay hiển thị số lượng thư viện bằng 0.
- Kịch bản DVOR 220 v1 trước Environmental Setup chỉ bổ sung `configuration.environment` mặc định lúc đọc nếu thiếu toàn bộ nhánh. Không thay `runtime.environment`, không ghi lại nguồn, bản đã cấp hoặc điểm thi. Cấu hình lỗi vẫn bị từ chối.
- Kiểm tra: `npx vitest run tests/dvor220/scenario.test.ts tests/api/dme320-scenario-parameters.test.ts tests/layout/scenario-management-workspace.test.tsx tests/layout/scenario-library-controls.test.tsx`.

## DVOR 1150A — Chỉ báo PMDT và chuyển máy khi mất Carrier

- SELEX 571150A-0002 Rev. E, §2.3.2.14.1.9, §2.3.2.17.2, hình 3-1, 3-7, 3-10, 3-31, 3-34, 3-37, 3-38, 3-46, 3-49. Phân biệt Main Select với Antenna Select, Integral/Standby với MON1/MON2, và mức Primary/Secondary với Pre-Alarm. Bypass chặn bảo vệ, không che số đo. Khi chuyển máy thành công không giữ đèn shutdown toàn đài; trạng thái lỗi trước chuyển có trong Fault History.
- `createCsbPractice()` tạo `tst-tx1-rf-transfer-v2`, mở ngay sau khi bảo vệ chuyển máy (Remote, không Bypass). Theo thứ tự Main / Antenna / Load / Off: TX1 `G / – / – / R`, TX2 `– / G / – / –`. Integral lấy tín hiệu đang phát; Fault History lưu một sự cố TX1, không cộng thao tác học viên. Xem trước và làm lại dùng cùng trạng thái. Khi tải lại bài tự động, giữ riêng Main Select và Antenna; phiên cũ thiếu Main dùng máy chính của đề. Bộ định thời vận hành tự do không thay đổi. Xem Transmitter Data và Fault History, bật Local / Bypass, TX1 Load, mở lại Transmitter Data kiểm tra Carrier, TX1 Off, thay đúng khối rồi chọn TX1 Antenna và hiệu chỉnh. `createCsbPractice("maintenance")` giữ nguyên bài đã công bố, bắt đầu trong Local/Bypass; không tự ghi lại bản cũ.
- Quy ước mô phỏng khi mất hoàn toàn Carrier: `LOW` cho RF Level, `—` cho số đo không giải điều chế được và VSWR không có công suất thuận. Không giả định đây là ký tự firmware thật. Các đèn phụ của PA/AGen và Az Fault là ánh xạ huấn luyện, không phải bảng chân trị của hãng. Bộ chia tần số và các nhánh SB độc lập. Không hiển thị nhãn chẩn đoán khối trên PMDT.
- Bài chỉ mô phỏng chẩn đoán và khôi phục, không thay thế quy trình thao tác thực địa tại §6.4.23 (tắt thiết bị, ESD, đo bằng thiết bị ngoài, Config Backup, hoàn trả NORMAL STATE). Không ghi cấu hình trạm thật hoặc hồ sơ thi. Kiểm thử: `npx vitest run tests/vor/csb-practice.test.ts tests/vor/csb-annunciation.test.tsx tests/vor/native-monitor-routing.test.ts`.

## DVOR 1150A — Ôn tập mất công suất sóng mang TX1

- `createCsbPractice("maintenance")` tạo bài TST riêng `tst-tx1-rf-recovery-v1` với `practiceRepair: "csb-tx1-v1"`. Lưu nguồn và tích **Ôn tập** riêng. Không tự seed khi deploy; không gắn vào thư viện Kiểm tra. Chỉ dùng với phiên bản hỗ trợ bài này. Bài SELEX cũ vẫn chấm theo điều kiện cũ.
- Học viên đọc **Transmitters → Data**, chọn một vị trí trong **Thay khối/card**, rồi bấm **Thay**. Chọn nhầm không phục hồi sóng mang; các lần thay đều ghi trong nhật ký. Bài không tự đổi cấu hình khi tích ô. Chọn đúng 1A5A3 thì quay về PMDT, hiệu chỉnh **Output Power Scale** và **Carrier-Sideband Phase Offset (Fine)** trên TX1, Apply, bỏ Integral Monitor Bypass. Yêu cầu TX1 nối anten, 100 W và cả hai Monitor xanh. Hướng dẫn giải chỉ đọc trạng thái, không tự thao tác.
- Mô hình huấn luyện, không phải quy trình bảo trì máy thật: mức sau thay 80 W, pha Fine −40°, đích 100% / +33° với Coarse 180° theo cấu hình TST. Đường CSB định chuẩn 100 W, tách khỏi các nhánh SB; chỉ dùng trong lượt này. Giới hạn công suất riêng của bài không ghi vào cấu hình trạm.
- Kiểm tra: `npx vitest run tests/vor/csb-practice.test.ts tests/components/csb-card.test.tsx tests/api/scenario-libraries.test.ts`. QA PostgreSQL cô lập: lưu → cấp → học viên kiểm tra → thử nhầm TX2 → thay TX1 → hiệu chỉnh → nộp → đọc nhận xét.

## Điều hướng thiết bị — Back

- Nút `Back` dùng chung cho phần mềm khai thác và sơ đồ khối → `/simulator`, danh sách kịch bản → `/authoring`, danh sách ôn tập → `/review`. Mở trực tiếp, tải lại hay mở tab mới đều về đúng danh mục, không phụ thuộc lịch sử trình duyệt.
- Trong bài ôn tập, `Back` về danh sách của thiết bị. VHF và VSAT đóng bài tại chỗ, giữ ngôn ngữ và tải lại danh sách; không thoát khi đang nộp. ADS-B giữ riêng lối vào `/student/ads-b` và `/review/ads-b`. Không thay phím thiết bị, bước trước của trình soạn hoặc điều hướng phiên thi.

## VSAT TST — SCPC + TDM/TDMA

- [Điều khiển từ xa VSAT](docs/simulators/vsat-remote.md): trong **BUC Web** và **CDM Web**, chọn HTTP cho giao diện thiết bị, SNMP cho MIB Browser hoặc Telnet cho khung M&C. Chọn **Điều khiển** để vào Telnet. LPOD: `Config | Amplifier`, kiểm tra bằng `<1/ATT?`. CDM-570AL: `<1/TFQ?`. Chỉ xử lý cục bộ trên trạm TST. CEL có bảng Control Panel; RADview có tìm kiếm và Event Browser.

- `/simulator/software/vsat` · `/simulator/software/vsat/block-diagram`. Mở **GEO** để xem TP. Hồ Chí Minh ↔ Song Tử Tây / Trường Sa Lớn và thử mưa, lệch anten. Chọn **Sơ đồ khối** để xem thiết bị hoặc **Đi theo tín hiệu**. **Chế độ 2D nhẹ** giảm số gói hiển thị và hiệu ứng khi máy yếu. Mặt máy, đấu nối, Web, RADview và sơ đồ dùng chung trạng thái. **Điều kiện mô phỏng** chỉ có khi thực hành tự do. Đổi tuyến sẽ đặt lại trạm. Điều khiển phát hình không dừng giờ làm bài.
- `/authoring/vsat` và `/review/vsat`: soạn theo mẫu, lưu, cấp bài riêng cho Ôn tập hoặc Kiểm tra. Trước khi cấp bài cần migration mới `0022_vsat_scenario_parameters.sql`. Dùng PostgreSQL thử nghiệm cô lập; `npx vitest run tests/vsat`. Không dùng cấu hình, tài khoản hay thiết bị thật.
- [Đối chiếu nguồn và giới hạn](docs/simulators/vsat-fidelity-audit.md) · [Dựng hình](docs/simulators/vsat-assets.md) · [Soạn và chấm](docs/simulators/vsat-training.md).

## VHF Jotron TR7750 — TST

- Hiển thị: RCMS giữ thanh công cụ sát mép khung cuộn thiết bị, không che đầu máy và hàng tab. RRC bố trí phím theo bề rộng LCD để dòng kênh và LAN1/LAN2/RTP luôn nằm trên thanh PTT.

- **Kịch bản → Đáp án & chấm điểm**: bật **Giới hạn vị trí thao tác** để chọn mặt máy, sơ đồ hoặc ứng dụng được cấp. Không bật thì giữ cách làm bài cũ. [Cách cấp quyền](docs/simulators/vhf-training.md).
- **Sơ đồ khối**: lọc tám tuyến, chọn khối để kiểm tra thông số, vị trí và báo động. Mũi tên đứt là đường ngắt; vạch phân cách là hai nhánh độc lập. Tại mặt trước trong chế độ tự do, bật **Theo dõi tín hiệu** để xem đường phát trong lúc giữ PTT. [Đấu nối và căn cứ](docs/simulators/vhf-signal-paths.md).
- **RRC** và **VCS** là hai vị trí thao tác riêng. Chọn Tx rồi giữ PTT để phát; nhả để dừng. RRC: bánh răng → TRx → chọn kênh → Gọi kênh. VCS: System xem LAN1/LAN2, Settings chỉnh kênh. Bật âm thanh để nghe tín hiệu thử và tiếng hồi. [Tham chiếu và bài thực hành](docs/simulators/vhf-remote.md).
- **RCMS** và **MDT** mở riêng, dùng chung trạng thái máy. RCMS: chọn thiết bị, xem bản đồ TST, báo động, sự kiện và thống kê. MDT: chọn thiết bị, sửa các tab rồi **Lưu**. Hai bài tại **Thực hành RCMS** và **Thực hành MDT** dùng dữ liệu riêng, không ghi điểm thi. [Hướng dẫn và giới hạn](docs/simulators/vhf-remote.md).
- **Mặt sau → Thực hành đấu nối**: chạm giắc đang cắm để rút, chọn phích rời rồi chạm giắc đích. Esc hủy chọn. Vuốt ngang hoặc chọn máy để di chuyển dọc tủ trên điện thoại. Hai bài cục bộ kiểm đường giám sát nguồn và liên kết thu–phát. [Cách nối và giới hạn](docs/simulators/vhf-rack.md).
- **PSU-7006**: chạm PSU để nhìn gần hai đèn AC và ON. Trong **Mặt sau**, thao tác trên giắc AC INPUT, DC INPUT, DC OUTPUT và REM1/REM2. **Thực hành tại bộ nguồn** hiển thị hai mặt cùng lúc cho hai bài chuyển nguồn và khôi phục sau mất điện. Không tác động phiên thi. [Giới hạn nguồn và chỉ thị](docs/simulators/vhf-rack.md).
- **TA-7650**: chạm TRANSMITTER để nhìn gần. Giữ và rê ngang núm để xoay, nhấn để chọn. Tại Mặt trước → Thực hành tại máy phát có hai bài độc lập: gọi kênh và thử PTT, sau đó chẩn đoán bằng BITE. Không ghi điểm thi. [Thao tác và giới hạn](docs/simulators/vhf-rack.md).
- **RA-7203**: chạm chữ RECEIVER để phóng to/thu nhỏ; A/B/C là ba phím trống theo thứ tự trái → phải. Giữ chuột trái ở bất kỳ vị trí nào trên núm và rê ngang: sang phải tăng, sang trái giảm. Có thể lăn chuột hoặc dùng phím mũi tên; nhấn núm để chọn. Trên LCD chọn `...` để quay lại. Không còn thanh tổng hợp tham số bên ngoài thiết bị.
- **Thực hành tại máy thu** ở Mặt trước: hai tình huống TST mất tiếng loa độc lập với Ôn tập và kỳ thi. Chọn Bật âm thanh để nghe tín hiệu thử. Kiểm tra thu thay đổi tín hiệu vào; chỉ tắt SQ không được tính là khôi phục. Không ghi điểm hay gửi thao tác lên máy chủ. [Đối chiếu mặt máy](docs/simulators/vhf-rack.md).

- `/simulator/software/vhf` và `/simulator/software/vhf/block-diagram`: mặt trước, đấu nối, sơ đồ, RCMS/MDT và RRC/VCS dùng chung trạng thái trong một lượt. Đổi màn hình bằng các nút trong simulator để giữ lượt hiện tại. Giữ ON/OFF khoảng 2 giây; PTT hoạt động khi giữ. Mở **Điều kiện mô phỏng** để đặt lỗi trong chế độ tự do.
- Dùng kênh mẫu CH 01–100, không kết nối hệ thống thật. Âm thanh mặc định tắt. Chỉ yêu cầu quyền micro khi nhấn **Bật micro**. Ghi tại máy là lựa chọn riêng, tối đa 30 giây, không tải âm thanh lên máy chủ. Khi không cấp quyền có thể dùng âm mẫu.
- Kịch bản `/authoring/vhf` và Ôn tập `/review/vhf` dùng mã `vhf`. Cần migration `0021_vhf_scenario_parameters.sql` trước khi phân phối bài. Không sửa các migration đã áp dụng. Chạy `npx vitest run tests/vhf` và quy trình kiểm tra của dự án, luôn dùng CSDL thử nghiệm cô lập.
- [Đối chiếu manual và giới hạn mô hình](docs/simulators/vhf-jotron-tr7750-fidelity-audit.md) · [Nguồn hình ảnh](docs/simulators/vhf-assets.md).

## Ngừng AI worker — Ôn tập và Kiểm tra

- Chỉ triển khai target `web` (Node 24). Giữ `CNS_PUBLIC_ORIGIN`; không cần khóa hay endpoint AI. Tắt Auto Deploy và webhook riêng của worker, không tắt webhook web. Giữ tài liệu riêng và dữ liệu cũ ngoài image.
- **Hướng dẫn giải** chạy cục bộ. Bỏ Hỏi AI. `GET` và `POST /api/ai/practice-hints` trả `410 AI_PRACTICE_HINTS_RETIRED` cho tab cũ, không truy vấn dữ liệu hay ghi yêu cầu.
- **Nộp bài** lưu minh chứng bất biến theo Idempotency-Key. Các đường dẫn `/api/ai/practice-submissions` và `/api/ai/attempt-feedback` được giữ để tương thích; nhận xét kỹ thuật dựa vào bản đã nộp, không đợi hàng đợi, không đổi điểm. Không công bố lời giải trong phiên thi.
- Web Node.js tự kiểm tra phiên quá hạn theo lô tối đa 25 sau mỗi 3 giây kể từ lần kiểm tra trước, kể cả khi thí sinh đã đóng trình duyệt. Thời hạn vẫn do PostgreSQL quyết định.
- Triển khai có kiểm soát: sao lưu và thử phục hồi trước; đưa web không cần job lên trước rồi chạy migration `0020` để ngừng tạo job Ôn tập, thi bằng mã và thi cũ. Không chạy migration trước web cũ vì phiên bản cũ yêu cầu có job để lưu bài. Không sửa các migration đã áp dụng, kể cả `0019` riêng trên production. Nếu quay về bản web cũ, cần khôi phục trigger tương ứng trước. Kiểm tra nộp liên tiếp và tải lại với PostgreSQL cô lập.

## Dạng sóng sơ đồ khối theo báo cáo đài Cam Ranh

- Ảnh cắt từ manual cũ đã được thay bằng ảnh thực tế trong mục “DẠNG SÓNG CỦA THIẾT BỊ” của báo cáo kiểm tra kỹ thuật định kỳ đài DVOR/DME/ADS-B Cam Ranh (26/09/2026):
  - DVOR 220: CMA TP Carrier ENV; TP LSB SMA (1A2A1) COS/SIN ENV; TP USB SMA (1A3A1) COS/SIN ENV; Card Monitor Composite; PDC Carrier/LSB COS/LSB SIN/USB COS/USB SIN.
  - DME 320: RXU Log Video; HPA Detected Video (REPLY ENV); TXU Detected Video.
- Dung sai các rail nguồn lấy từ manual: DVOR 220 Table 5-3 (PDF 416) — ±5% cho +5/+8/+15/−15/+28/+50 V, ắc quy 24 V > 24 V, AC/DC +28 V ±5%; PMU nay có nominal/dung sai thay vì “Figure không nêu dung sai”. DME 320 giữ §6.5.9 (PDF 310): DC/DC-A và DC/DC ±0.25/±0.4/±0.75/±2.5 V, +28V_TP không có hàng trong bảng.
- Giá trị đo thực tế của đài Cam Ranh (báo cáo KTĐK quý 3/2026 VOR và tháng 09/2026 DME) được ghi riêng ở trường `stationMeasurement` và hiển thị thành dòng “Đo tại đài Cam Ranh” trong hộp thoại điểm đo, không thay nominal/dung sai: DVOR 220 — SYN J1 và TP33–TP36; DME 320 — RXU LOG VIDEO, HPA REPLY ENV, TXU DETECTED VIDEO, TXU FREQ., PMU ACDC VOLT.
- Ảnh mới nằm ở `public/equipment/<thiết bị>/waveforms/camranh-*.webp` (800×450), `source` ghi rõ báo cáo Cam Ranh và figure manual cũ bị thay. Các điểm chưa có ảnh thực tế (CMA Ident, MSG TP49/TP61–TP64, MON TP47/TP48/TP51) vẫn giữ ảnh manual.

- **DVOR 220 Environmental Setup**: 4 bảng theo thực tế — Environmental Sensor (Smoke/Intrusion/Temperature #1–#3; dòng Setup, Label, Type, I2C Addr), Analog Input #1–#8 (Enable), Analog Output #1–#8 (Enable, Default Value), Digital Input #1–#16 (Enable); cấu hình lưu ở `configuration.environment` (mảng boolean + `analogOutputDefaults` theo cổng) để hợp với bộ kiểm tra an toàn của trình soạn kịch bản AI; nhãn/kiểu cảm biến được phép để trống.
- Mẫu DOCX `public/templates/ai-scenario-*.docx` sinh lại bằng `scripts/export-ai-authoring-forms.mts` + `scripts/generate-ai-authoring-templates.py` mỗi khi thêm trường cấu hình.

- **DVOR 220 Setup**: bảng 4 cột `Items | Settings | Units | Helper` (đơn vị tách từ nhãn `X (đơn vị)` hoặc prop `unit`); Monitor Limit Setup 9 cột `Items, Lower Alarm, Lower Warning, Nominal, Upper Warning, Upper Alarm, Units, Helper, Primary/Secondary`.
- **DME 320 Monitor Limit Setup**: Alarm Delay nhập theo giây (lưu ms trong cấu hình).
- **History Log (cả 2 thiết bị)**: thêm tab `All | Alarm | Control | Event` trên bảng kết quả.

- **Setup (cả 2 thiết bị)**: bảng `Items | Settings | Units | Helper` với dòng nhóm gập được; công tắc là ô chữ `On`/`Off`. DME 320: `SettingsTable`/`SettingsGroup`/`Field`/`SwitchRow` trong `dme-320/ui/setup-screens.tsx`; DVOR 220: `FormGridHeader`/`FormField`/`FormSwitchRow` dạng bảng CSS trong `dvor-220/ui/setup-screens.tsx`.
- **DME 320 Monitor Limit Setup**: cột `Items, Lower Alarm, Lower Warning, Nominal, Upper Warning, Upper Alarm, Units, Primary/Secondary, Alarm Delay, Units`.
- **DME 320 History Log**: nút `Search`, `Save CSV`, `Save PDF` (hai nút lưu tắt trong mô phỏng); bảng `Time | Detail | Type | UserID`.
- **DME 320 User Management**: nút `Add User` (mở hộp thoại) / `Delete User`, bảng `No. | User Name | Access Level` có ô chọn.

- **DME 320 Executive/Standby Monitor**: bỏ bảng 8 cột kèm giới hạn, dựng lại theo mẫu thực tế — `ReadingSection` (details/summary) cho từng nhóm (System Parameters, Pulse Shape and Spacing, Frequency and Power, Identification) và cặp `ReadingBar` MON1 | MON2 cạnh nhau (đèn trạng thái, thang giới hạn, con trỏ, giá trị) trong `ui/reading-section.tsx`.
- **DVOR 220 Home**: `.homeStatusPanel` bỏ cột cố định (150/112/220/235 → 120/100/minmax(0,1fr)/minmax(170px,210px), gap 8, padding 8); `.stationFacts` dùng `repeat(2, minmax(0,1fr))` — hết tràn 14px, “Control available” hiện đủ.


- **Executive Monitor / Standby Monitor**: `.monitorGrid` xếp MON1/MON2 một cột (mỗi bảng 736px trong khung 738px) — không còn cuộn ngang, hiện đủ 8 cột (Alarm High, Unit).
- **Monitor Limit Setup**: bỏ `min-width: 920px` của `.editTable`, input 52px, select Class 96px, cột Parameter 96px — bảng 736px, đủ 9 cột.
- **History Log (PMDT/LMI)**: `.historyFilters` chuyển sang flex-wrap (label 170–340px, fieldset 200px) — hàng lọc xuống 2 dòng, không còn tràn `main` 934/770.
- **Nhãn công tắc**: `.slideSwitchLabel` bỏ nowrap/ellipsis, max-width 150px, cho xuống dòng; Environmental Setup dùng `.setupGridTwo` (2 cột); rãnh công tắc bớt padding phải để chữ BYPASS không bị cắt.
- **Thanh tab**: `.tabList` flex-wrap, `.tabHost` hàng đầu `auto` — tab xuống dòng thay vì bị cắt từ tab thứ 6.
- **User Management**: section Add User dùng `.setupSectionWide` (span 2 cột) — select Security Level hiện đủ nhãn.


- **RMS Data → A/D Data**: bảng Temperature dùng `table-layout: fixed` và độ rộng cột cố định nên nằm gọn trong cột phải; không còn bị `overflow-x: hidden` cắt mất cột Hi Limit và Unit. Hai bảng Transmitter 1/2 giữ nguyên.
- **RMS Configuration → General**: cột nhãn mở rộng từ 96px lên 110px (`.dvor1150-rms-general-columns` 264px + 355px) để nhãn “Shutdown Delay (seconds)” không bị cắt chữ; Station grid giữ cùng bề rộng cột.
- **Monitors → Data → Notch / Sideband Antenna VSWR**: nhãn trong toolbar dùng inline-flex và ô số rộng 58px, nên nút ▲▼ không đè lên chữ “Executive Alarm” và checkbox không đè lên ô Tolerance.
- **Monitors → Data → Test Data**: khung Test Results mở rộng từ 160px lên 330px, nhãn Monitor 1/2 nằm một dòng và các ô giá trị không tràn viền khung.


- Transmitter Data kết thúc ở VSWR. Tab **Transmitters → Configuration → Integral Monitor Data** xem cùng lúc hai monitor, không thay đổi draft. Ghi nhận lượt xem riêng `tx-config-integral`, không tính thay thao tác kiểm tra ở menu Monitors.
- Đưa Standby, thông tin giới hạn mô phỏng và cấu hình đã áp dụng ra ngoài cửa sổ máy. Test Generator vẫn có đủ cấu hình, bốn ô kết quả theo ảnh trạm; không thay đổi năm hiệu chuẩn hoặc phép tính. Ground Check tách Legend khỏi đồ thị, giữ Run/Cancel, trạng thái chạy, lỗi và cảnh báo an toàn. Diagnostics không chèn hướng dẫn vào ô kết quả trống.
- Chỉnh nhãn Monitor Antennas, RMS General, bảng Volts/Amps dùng chung tên hàng và Parameter Change chỉ hiện Time Tag, User Name, File. Không thay đổi bản ghi lưu, phép đo hoặc cách chấm.

## DME 1119A — PMDT theo ảnh trạm

- Bỏ khỏi cửa sổ PMDT các hàng/khối chỉ có ở bản mô phỏng: Audio Select và System Fan (RMS Status), BCPS Charger (Power Supply Data), cột Parameter/State (Parameter Change), cột Parameter (All Monitor Data, TX Configuration monitor data), Equalization Pulses Enabled (TX Nominal), cột Condition (TX Data), dòng Measured (Decoder), câu báo không có fault. Menu System bỏ Simulation Parameters; nút **Simulation Parameters** chuyển ra thanh công cụ ngoài cửa sổ. Ba lệnh RMS không có trên ảnh trạm (Set Time and Date, Reset RMS CPU, Reset Station Hardware) bỏ khỏi menu.
- Ghi chú mô hình Diagnostics/Special Tests, bảng Calibration Data và nhắc Save/Load chuyển ra ngoài cửa sổ bằng `TrainingOutlet`; không đổi engine, số đo hay cách chấm.
- Khôi phục điều khiển theo ảnh trạm: Voting Logic dùng radio OR/AND; Special Tests có tab Manual Tests, radio chọn một chế độ test, Monitor Selection Normal/Monitor 1/Monitor 2/Both, Interrogation Frequency dạng dropdown, tiêu đề Tx #1/Tx #2; thêm nút Disable Calibration Parameters (cờ phiên `calibrationParametersDisabled`) và đủ 9 dòng self-calibrated; Test Results → Alarm Limits bỏ VSWR và dùng Tx/Rx Freq Error; RMS Configuration → General dùng nhãn Smoke Alarm, Intrusion Alarm, Exit/Entry Delay (minutes); tiêu đề bảng Monitors/RTCs; Power Supply Limits dùng chung nhãn cho Volts/Amps; Home dùng khối logo Selex ES.
- Sửa bố cục: nhãn Transmitter Frequency không bị nút Display DIP Switch Settings đè; tiêu đề bảng Power Up Results không xuống dòng.
- Ô số trong RMS Configuration hiển thị đúng số chữ số như ảnh trạm (A/D 2 chữ số, dòng điện 1, nhiệt độ nguyên) kèm nút tăng/giảm; ô chỉ đọc dùng mũi tên trang trí. Interlock Control hiển thị “None” nhưng vẫn lưu “Not Applicable” để không đổi cấu hình cũ.

---

## Giao diện chung — thanh điều hướng và chân trang

- Header và footer dùng bảng màu tối của trang chủ trên mọi trang có khung chung. Phần nội dung vẫn theo giao diện của từng trang, không đổi màu màn hình mô phỏng, không thêm khung vào trang đăng nhập.

- Các trang chọn thiết bị **Simulator**, **Kịch bản** và **Ôn tập** dùng chung nền lưới caro 5 rem với danh sách kịch bản. Lưới chỉ hiện ở khoảng trống quanh các thẻ thiết bị.
- Thẻ thiết bị chuyển nhẹ từ xanh nhạt sang trắng. Ảnh và tên nằm bên trái, nút bên phải: hai nút xếp dọc trên Simulator, một nút căn giữa trên Kịch bản và Ôn tập.

## Kịch bản — danh sách theo thiết bị

- Cả sáu trang thiết bị bỏ đường kẻ trên nút **Tạo kịch bản**. Nền ngoài bảng dùng lưới caro lớn như ảnh bìa trang chủ (ô 5 rem, nét 1 px mờ dần về bên phải); các hàng kịch bản xen trắng và xanh xám nhạt. Mở chi tiết không làm đổi màu các hàng kế tiếp. Không đổi thao tác lưu, chọn thư viện hay chấm điểm.

- Danh sách **Ôn tập** của cả sáu thiết bị và các trang danh sách cũ (`/student/vor`, `/student/dme`, `/student/dvor-1150`, `/student/ads-b`, `/admin/vor`) dùng cùng nền caro ngoài bảng và hàng trắng xen xanh nhạt như Kịch bản. Khi tìm kiếm hoặc chuyển trang, màu xen kẽ theo thứ tự đang hiển thị. Khi chưa có bài, thông báo nằm trên nền trắng và vừa vùng nhìn của bảng trên điện thoại.

## Giám khảo và Thí sinh — danh sách kỳ thi

- Dùng nền caro và màu hàng như Kịch bản cho danh sách kỳ thi, bộ đề, bảng mã, phân công giám khảo, thí sinh và môn thi. Danh sách kỳ thi đang mở/sắp diễn ra vẫn đánh dấu kỳ thi đang chọn. Bảng rộng cuộn trong khung, không kéo giãn trang. Không áp dụng nền này cho bản in, phiên làm bài hay trang chấm điểm.

## Ôn tập — Hướng dẫn giải theo trạng thái mô phỏng

- **ADS-B / QCMS**: bảy ô trong cửa sổ Giám sát cảm biến dùng nền sáng và màu chữ, biểu tượng riêng để không trộn nền tối của simulator với chữ tối của cột Ôn tập. Giữ màu cảnh báo SNMP và GPS.

- Bật **Hướng dẫn giải** ở cột phải để xem một thao tác tiếp theo. Hệ thống đọc lại trạng thái của đúng lượt làm, tự cập nhật khi có tiến triển và thông báo **SOLVED** khi thỏa điều kiện của bài. Người học tự thao tác, xác định phần cứng (nếu có) và tự nộp bài. Làm lại hoặc đổi bài phải bật lại hướng dẫn. Không gắn hướng dẫn vào chế độ thi.
- SELEX dựa vào màn hình đã xem, thao tác đã được chấp nhận, mục tiêu cấu hình và chẩn đoán; MOPIENS dùng trạng thái hiện hành và tiêu chí khôi phục; ADS-B theo luồng QCMS/Terminal và chuỗi thao tác của kịch bản. Không suy đoán thông số khi thiếu căn cứ. Không thay đổi cách chấm điểm hoặc xuất bản lại nguồn.
- Không gọi dịch vụ bên ngoài, không tạo job, không gửi nhật ký qua mạng để chọn bước.

## Kịch bản — nguồn thông số DVOR 220 và lỗi Monitor DME 1119A

- **DVOR 220**: tại bước Trạng thái ban đầu, chọn **Theo trạm** hoặc **Riêng TX1/TX2** ngay cạnh thông số. Giá trị theo trạm bị khóa và cập nhật theo cấu hình trạm. Đổi nguồn giữ nguyên giá trị riêng đã nhập, không ghi đè TX còn lại. Nhóm 30 Hz dùng chung công tắc với Voice, điều chế IDENT dùng chung với mã IDENT. Transmitter Setup hiển thị đúng giá trị của nguồn đang chọn; giữ nguyên quy tắc Apply và các công thức giám sát.
- **DVOR 220 — kết thúc bài**: khôi phục đường phát đã cấp và các kênh giám sát; chờ ổn định, trả cả hai Monitor về Auto và rời MAINT. Không tính đạt chỉ vì tắt giám sát hoặc dùng ngưỡng/hiệu chỉnh khác để che sai số. Đây là chính sách chấm của ứng dụng, không thay đổi logic bảo vệ máy. Đối chiếu 220 DVOR Tech Manual 20240320, PDF 79 (Bypass), PDF 287–288 (Fig. 4-108, Table 4-34).
- **DME 1119A**: Monitor Offset trong bài thay khối tạo sai lệch trên đường đo thay vì ghi vào hiệu chuẩn. Bài chỉnh bằng PMDT vẫn dùng giá trị hiệu chuẩn chỉnh được. So sánh các trường bị khóa với trạng thái được cấp; không ghi lỗi vật lý vào cấu hình lưu trạm. Phân biệt cảnh báo cục bộ với kết quả bỏ phiếu AND/OR của nguồn Integral/Standby.
- **DME Diagnostics**: chế độ tự do và kịch bản dùng chung đồng hồ mô phỏng (Full 60 giây, On Air 30 giây, có thể hủy). Chỉ ghi nhận thao tác bắt buộc khi hoàn tất. Kết quả theo trạng thái máy, không lấy chuỗi đáp án hoặc mã card từ đề; đây không phải mô hình BITE thật. Trình soạn cảnh báo nếu chưa có lỗi vật lý mà mô hình nhận diện được. Xem 1119A-0001M Rev. M, trang 2-38, 3-23 và §3.6.11.2 trang 3-64; thời gian là quy ước huấn luyện, không phải thông số hãng.
- **Lượt làm bài DME**: bắt đầu lượt mới/Restore xóa minh chứng, kết luận và lần chẩn đoán đang chạy. Nạp lại checkpoint hợp lệ cùng phiên là luồng riêng. Cửa sổ phần cứng đứng trên các bảng Ôn tập. Bài thi đã đóng dùng kết quả kỹ thuật máy chủ lưu cùng bài nộp nếu hợp lệ. Khi nộp cả phiên hoặc hết giờ, hệ thống đối chiếu lại các bản nháp còn mở của hai thiết bị; không sửa bài đã nộp hay tự phát hành lại đề.

## Giao diện — typography, nút bấm console, hero và chân trang

- **Typography**: chuyển font UI chính sang **Google Sans Flex** (SIL OFL 1.1, license trong `public/fonts/google-sans-flex/OFL.txt`), self-host ba subset woff2 (vietnamese, latin-ext, latin) với biến trục `wght` 100–900 và `opsz`. Subset vietnamese phủ đầy đủ nguyên âm móc (ơ/ư), dấu kết hợp và chữ ghép U+1EA0–1EF9, khắc phục giới hạn dấu tiếng Việt của font Latin-centric trước đó. Geist Mono vẫn làm font số liệu kỹ thuật. Proxy chỉ miễn xác thực cho đúng ba tệp WOFF2 mới để trang đăng nhập tải được font.
- **Nút bấm kiểu thiết bị CNS**: hệ `.cns-btn` dùng chung cho shell và workspace — bezel nổi khi nghỉ, lún 2 px và phát sáng trong khi nhấn, theme-aware light/dark qua token hiện hữu, tôn trọng reduced-motion. Variant mặc định, `--primary`, `--danger` cho `Button`/`ButtonLink` dùng chung; variant `--action` (cyan đặc) cho CTA cam kết cao và `--console/--console-amber` (kính phát sáng) cho các nút trên nền tối landing. Focus ring Tailwind được compose vào hệ shadow bezel, không bị che.
- **Hero trang chủ**: ảnh trôi chậm kiểu điện ảnh, cụm chữ vào theo cascade, vệt quét radar qua lưới; toàn bộ CSS-only, gate `prefers-reduced-motion` và giữ nguyên bố cục tĩnh khi tắt chuyển động.
- **Chân trang**: `AppFooter` mới trong AppShell — brand ATTECH, nhóm liên kết Điều hướng/Không gian làm việc theo vai trò đăng nhập (khách không thấy liên kết private), theme theo route, ẩn khi in và không render ở `/login`.

## Rà soát tương phản trên các màn hình chính

- Tăng tương phản nhãn độ khó, bộ đếm, ô tìm kiếm và cảnh báo tải dữ liệu ở Kịch bản/Ôn tập; giữ chữ dễ đọc trên nút tạo kỳ thi, cấp mã và vào phiên thi cả khi chưa thể bấm.
- Tách màu chữ trạng thái MOPIENS khỏi màu đèn mô phỏng, tăng độ rõ của tab, menu đang chọn và thông tin kết nối. Gợi ý trong terminal ADS-B vẫn đọc rõ trên nền tối. Giữ viền focus rõ khi dùng bàn phím, phân biệt ô thư viện đang khóa khi lưu và giữ chữ tab đã chọn rõ khi rê chuột. Không đổi trạng thái thiết bị, quyền thao tác hay cơ chế chấm thi.

## Quản lý kỳ thi — xóa vĩnh viễn

- Giám khảo dùng biểu tượng thùng rác trong cột **Thao tác**, đọc cảnh báo rồi chọn **Xóa vĩnh viễn**. Có thể xóa kỳ thi ở mọi trạng thái, kể cả đã cấp mã. Mã dự thi, phiên thi, bài làm, điểm và kết quả liên quan bị xóa; thí sinh đang thi sẽ bị gián đoạn. Thao tác không thể hoàn tác.
- Server xác thực quyền giám khảo (admin) và xóa toàn bộ dữ liệu phụ thuộc trong một giao dịch. Không ảnh hưởng kỳ thi khác, tài khoản thí sinh hoặc thư viện kịch bản. Nếu có thao tác đang ghi hoặc AI đang xử lý phản hồi, hệ thống chưa xóa dữ liệu và yêu cầu thử lại.

## Trạng thái CI GitHub

- Workflow **CI** chạy tự động cho pull request và khi push vào nhánh `main`. Vẫn có thể chạy thủ công qua **Actions → CI → Run workflow**.
- Workflow CI độc lập với webhook triển khai Dokploy; các lệnh lint, typecheck, test, build cục bộ không thay đổi.
- Các bài kiểm thử tài liệu AI, kho tri thức và hàng đợi PostgreSQL tạo dữ liệu tạm trong thư mục tạm của hệ điều hành, không phụ thuộc vào thư mục riêng của máy chạy.
- Dữ liệu giả lập cho luồng tải tài liệu phản ánh chế độ trả về của API; hai bài kiểm thử duyệt toàn bộ danh mục DVOR 1150A có thời gian chờ riêng để chạy ổn định trong bộ kiểm thử đầy đủ.

## Danh mục Simulator

Mỗi model có một thẻ, dùng cùng tên thiết bị với menu điều hướng. Trên máy tính, các model đang hoạt động đều có hai lối vào trên cùng thẻ: **Phần mềm khai thác** và **Sơ đồ khối**. Danh mục và trang chủ dùng chung đường dẫn khai báo của từng thiết bị. Liên kết phần mềm DVOR 1150 cũ vẫn chuyển về PMDT và giữ tham số URL. **DVOR 1150A** là model riêng.

Trên desktop, nút **Phần mềm khai thác** hiện con trỏ bàn tay khi có thể bấm. Cả ba nút “Phần mềm khai thác”, “Mở kịch bản” và “Vào ôn tập” dùng chữ 16 px, nét thường (400).

## DME 1119A — Local Control Unit (1A1)

- DME 1119A và DVOR 1150A dùng cùng mặt trước LCU: cùng cách bố trí màn hình, phím, đèn và núm âm lượng. LCD, đèn và lệnh điều khiển vẫn lấy theo mô phỏng của từng thiết bị.
- Trong **Sơ đồ khối**, chọn *Local Control Unit* hoặc vị trí **1A1** trên tủ để mở mặt máy. `Prev`/`Next` đổi giữa Integral Monitor 1/2, Standby Monitor 1/2 và Triggers; `Main` về màn đầu. LCD đọc từng monitor của PMDT. ERP chỉ có ở Integral; Triggers chỉ hiển thị nguồn đang chọn.
- Trong **Local**, `MAIN SELECT` đổi cả máy chính và anten; `ANTENNA` chỉ đổi tuyến. Với Hot Standby, cả hai lệnh bật máy còn lại vào tải giả. `OFF` tắt máy được chọn nhưng không đổi relay. Xem **TX Power** để phân biệt kết nối vật lý với công suất phát.
- `ALARM SILENCE` tắt còi cho các cảnh báo hiện có; `LAMP TEST` chỉ sáng đèn trong lúc giữ. `RESET` khởi tạo lại các điều khiển, không xóa lỗi, đổi hồ sơ hay đặt lại mật khẩu. Đây là mô phỏng đào tạo, không kết nối thiết bị thật.

## DVOR 1150A — Local Control Unit (1A1)

- Khi chuyển máy phát anten, máy còn lại mặc định **OFF**, kể cả khi cấu hình **Hot Standby**. Trong Local, có thể chọn **LOAD** để máy đó phát vào tải giả, rồi chọn **OFF** để ngắt RF; cả hai thao tác không đổi máy đang phát anten. Đèn LOAD chỉ sáng khi thực sự có RF vào tải giả, trừ khi bật LAMP TEST.
- Trong **Local**, LCU tắt còi nhưng vẫn hiển thị số đo và cảnh báo. Tắt cả hai TX thủ công để bảo dưỡng không tự khởi động lại và không bật cờ **Monitor Alarm Shutdown**; cờ RMS này chỉ báo khi bảo vệ thực sự ngắt trạm và chỉ tắt khi anten có RF trở lại (phát vào tải giả không tính).
- **RESET** khởi tạo bộ điều khiển trong 1,5 giây rồi nạp lại cấu hình gốc của trạm. Monitor vẫn ngắt hoặc chuyển máy đúng hạn khi có lỗi thật; tuyến do bảo vệ tự chuyển, liên động và lệnh OFF trong lúc khởi tạo được ưu tiên. Nếu người vận hành đã chọn rõ máy đang phát làm Main sau chuyển tự động, RESET có thể khôi phục tuyến gốc mà không đổi thời gian xác nhận lỗi đang chạy. RESET không thay cấu hình của kịch bản đang chạy.
- **F7 Apply** chỉ đổi cấu hình trong tab đang mở; tải lại trang hoặc mở tab khác bắt đầu từ `initialConfig`, không lấy trạng thái vận hành cũ. **F8** chỉ bỏ thay đổi chưa Apply. **Config Backup** lưu một bản riêng; **Config Restore** chỉ nạp bản đó vào tab hiện tại, không thay cấu hình gốc.
- Chuyển giữa PMDT và sơ đồ khối trong cùng tab giữ cấu hình đang chạy, bản nháp và yêu cầu **Config Backup** đang xử lý. Khi có hồ sơ máy chủ, chỉ dùng bản backup đã được máy chủ xác nhận; lỗi lưu không làm mất bản xác nhận trước đó. Nếu xung đột phiên bản, tải lại trước khi thử lưu lại.
- Nếu đăng xuất hoặc đổi tài khoản ở tab khác, tab cũ không thể đọc hồ sơ hay ghi **Config Backup** vào tài khoản mới; hãy tải lại trang trước khi lưu tiếp.

## Sentry — báo lỗi tùy chọn

- Tích hợp thủ công App Router bằng `@sentry/nextjs`: browser, Node/edge, lỗi Server Components và trang lỗi toàn cục. Không có DSN thì không khởi tạo SDK; tracing lấy mẫu `0.1`, không bật Session Replay hay gửi PII mặc định.
- Dokploy **runtime environment**: đặt `SENTRY_DSN` cho server/edge. Nếu thiếu, server/edge dùng `NEXT_PUBLIC_SENTRY_DSN` (nếu có ở runtime/build); browser chỉ dùng `NEXT_PUBLIC_SENTRY_DSN`, không bao giờ đọc biến server riêng.
- Dokploy **Docker build arguments**: đặt `NEXT_PUBLIC_SENTRY_DSN` để nhúng DSN công khai vào browser; thay đổi giá trị này cần build lại. Có thể đặt cùng DSN cho hai biến. Build/run không cần các biến Sentry nếu chưa dùng dịch vụ.
- Upload source maps chỉ bật khi có đủ `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT` ở **build time**; Dockerfile nhận cả ba qua build args. Không cần đặt chúng ở runtime. Token là secret: chỉ cấp trong hệ thống build tin cậy, không đưa vào `NEXT_PUBLIC_*`, Git, log hoặc image công khai; build args có thể xuất hiện trong provenance/cache của builder. Image runner không kế thừa các build args này.
- Kiểm tra cục bộ: `npm install`, `npm run lint`, `npm run typecheck`, `npm run test:run`, `npm run build` khi không đặt các biến Sentry. Không sửa workflow CI trong thay đổi này.

## Sơ đồ khối — đường tín hiệu và hiển thị trên màn hình nhỏ

- Nới khoảng trống cho đường nối và nhãn, làm mảnh nét và cố định kích thước mũi tên bằng `markerUnits="userSpaceOnUse"` trên **DME 320**, **DVOR 220**, **ADS-B**, **DME 1119A** và **DVOR 1150**. Giữ nguyên loại tín hiệu, hướng nối, ID và ánh xạ cabinet.
- **DME 320**: tách cổng theo trục y và hành lang giữa `RX VIDEO / ON CH` (`data`) và `TIMING / MOD` / `GAUSSIAN / RECT` (`pulse`) tại `overview` và `tx-rf`; nâng `min-width: 980px` cho `.systemDiagram` và tăng `opacity: 0.38` cho trạng thái `[data-muted]` để giữ độ đọc nhãn/mũi tên ở bố cục hai cột.
- **DVOR 220**: tách các đoạn trùng giữa loại tín hiệu khác nhau tại `overview`, `tx-rf` và `power-control`. Không phát hiện đoạn chồng mới hoặc nặng hơn giữa các loại tín hiệu khác nhau ở DME 320 và DVOR 220; vẫn còn một số đoạn dùng chung đường giữa các tuyến cùng loại.
- **DVOR 1150**: tách một số tuyến RF và giám sát, giữ kích thước chữ khi cuộn ngang trong khung trên mobile. **DME 1119A**: tách chú giải và chú thích hình khỏi các khối, dời nhãn bộ ghép khỏi đường tín hiệu.
- **DVOR 1150A**: giữ nguyên hai ảnh manual và tọa độ các vùng chọn khối; cải thiện khung hiển thị và cuộn ngang cho cả hai tab **Transmitter** và **Control & Monitoring**.
- Kiểm tra với Node `v24.22.3`: 80/80 test liên quan, 12/12 lượt kiểm tra Chromium cho ba thiết bị Selex ở 1680/390/320 px và 24 ánh xạ chọn khối → cabinet khớp bản trước. Lượt rà bố cục DME 320, DVOR 220 và ADS-B đạt 18/18 chế độ xem.

## DME 320 — điểm đo và tham chiếu manual

- Trong sơ đồ khối/cabinet, chọn module rồi mở điểm đo từ danh sách hoặc đúng connector trên mặt panel. Hộp thoại native hỗ trợ bàn phím, Escape, trả focus và cuộn trên mobile; hiển thị thiết bị đo, loại tín hiệu, giá trị/dung sai đã xác minh, điều kiện và nguồn trang/mục. Không có ảnh waveform thì không tạo đồ thị hay số đo giả.
- PMU dùng ba điểm `GND`, `BATT VOLT`, `ACDC VOLT` theo Figure 6-16/thủ tục đo nguồn, không sao chép rail +5/±15 V từ Table 3-13 đang mâu thuẫn. Năm nút chọn display vẫn chỉ là hình tham chiếu và display để `----`. SCU TP9 giữ rõ mâu thuẫn CAN TxD TTL với bảng +5 V; TCU bổ sung các test pin thiếu trong catalog.
- Ảnh Figure 6-4 gắn với **RXU LOG VIDEO / CH1** khi RF loopback, không gán thành waveform của MON Interrogation Trigger / CH2. Tách setup và số cursor của ảnh khỏi setup thủ tục, nominal/dung sai; phân biệt DME 320 high-power dùng HPA với nhánh DME 310 low-power.
- Quy trình calibration PMDT, ADJ1/ADJ2 và các kiểm tra bảo dưỡng hiển thị **chỉ đọc**. Không tạo hàm góc–điện áp/công suất, không thực thi Run/Apply hoặc ghi engine/store/kịch bản/điểm thi từ trang tham chiếu. Giữ khác biệt transmitter-output calibration với monitor-reading calibration và loss riêng của từng setup.
- Tận dụng manual/corpus đã trích có hash và trang nguồn; bản đầy đủ vẫn nằm ngoài Git/public/image. Kho Discovery Engine và thay đổi simulator là hai sản phẩm riêng. Tham chiếu đào tạo không thay thế tài liệu/quy trình an toàn khi bảo trì thiết bị thật.
- Kiểm thử: `tests/dme320/` và `node scripts/verify-dme320-measurements-browser.mjs` trên Node 24. Harness dùng component/CSS/assets thật ở loopback với production/development StrictMode, desktop/mobile, mọi điểm đo/connector và không có request ghi; không thay thế kiểm thử đăng nhập/route production. Git push không đồng nghĩa đã deploy.

## DVOR 220 — điểm đo và tham chiếu manual

- [Bản đồ tài liệu và báo cáo sai khác DVOR 220](docs/simulators/dvor-220-manual-fidelity-audit.md): sơ đồ chức năng, vị trí trên mặt thiết bị và cửa sổ PMDT trước khi sửa simulator.
- Từ cabinet/sơ đồ, chọn đúng LRU rồi bấm điểm đo trên danh sách hoặc connector tương ứng trên mặt panel để mở hộp thoại tham chiếu. Có thiết bị đo, loại tín hiệu, giá trị đã xác minh, điều kiện và nguồn trang/mục; điểm không có waveform không sinh đồ thị hoặc số đo giả.
- Giữ 12 ảnh scope có sẵn, tách cài đặt và số đọc của ảnh khỏi nominal/dung sai. SYN J1/J6, từng TP33–36 và từng test pin MSG/MON được định danh riêng; pin/jack/BNC giữ đúng loại. Không áp một hệ số coupling chung cho PDC hoặc hiển thị số PMU tĩnh như telemetry.
- CMA/SMA/PDC hiển thị quy trình hiệu chỉnh chỉ đọc theo manual, không sao chép vít DVOR 1150A hay tự tạo hàm truyền góc–số đo. TX Reading Cal./TX Setpoint Cal. được phân biệt; không ghi engine, store vận hành, cấu hình kịch bản hoặc điểm thi từ trang sơ đồ.
- Manual đầy đủ và corpus tra cứu HTML/JSONL lưu riêng ngoài repository/public assets; nội dung thiếu căn cứ hoặc mâu thuẫn vẫn được ghi rõ, không mặc định thành giới hạn hãng. Tham chiếu tài liệu không thay thế quy trình bảo trì thiết bị thật.
- Kiểm thử liên quan: `tests/dvor220/` và `node scripts/verify-dvor220-measurements-browser.mjs` trên Node 24. Browser harness dùng component/CSS/assets thật ở loopback, kiểm native dialog, keyboard/focus, mọi điểm đo/waveform và desktop/mobile; không thay thế QA route xác thực production. Source/Git và triển khai được báo riêng, không suy deploy từ build hoặc push.
- QA sau khi hợp nhất: tách nhãn AC OK/FAIL và DC OK/FAIL phía trên hai đèn tương ứng; dời tiêu đề EMU, MODEM và ASU-IF xuống dưới vít. Không đổi vị trí đèn, vít, cấu hình phần cứng hoặc phép đo.
- QA vòng 2: tách hai giắc JTAG trên MON và chừa khoảng cách giữa ejector dưới với chân đo MON TP51 và MSG TP64 (Fig. 7-17 / 7-11); không đổi vị trí chân đo hoặc tham chiếu tín hiệu.
- [Đối chiếu ảnh tủ Cam Ranh](docs/simulators/dvor-220-manual-fidelity-audit.md#đối-chiếu-ảnh-tủ-cam-ranh): vẽ ba AC/DC ở A1/A3/A5, khay AUX theo ảnh, nhóm đầu nối IFB và 1PD1 nằm dọc ở mặt sau. Khối không lắp chỉ chọn từ sơ đồ chức năng; không suy pinout, thứ tự BNC hay cấu hình bên trong ASU.
- ASU dùng P/N 0233-7211 (bản có Power Monitor) làm tham chiếu huấn luyện theo manual, không khẳng định đây là P/N của tủ Cam Ranh.

### DVOR 220 — cửa sổ PMDT (đợt Cam Ranh)

- Đưa cây Executive Monitor và các nhóm Setup về cấu trúc Cam Ranh, thêm hộp thoại Equipment Status Detail và bảng Thermal Control hai TX.
- CH.A/CH.B.1/CH.B.2 Monitor Readings dùng nhóm và nhãn Cam Ranh: Bearing Error, Modulation (30Hz/9960Hz/1020Hz AM, FM Index, 9960Hz Distortion), Frequency Error (Carrier/Sub Carrier) và Identification Code.
- Power Supply dùng đúng tên rail, bộ AC/DC và hai vị trí battery; số đo chưa mô phỏng theo từng module hiển thị `—`. Version là bản đối chiếu, không phải inventory trực tiếp; cập nhật firmware chỉ hiển thị.
- Monitor Reference Check xem trước báo động theo chiều dịch góc, không thay đổi thiết bị hoặc mô phỏng hệ quả executive. History Log tìm theo khoảng thời gian, loại bản ghi và user LMI; xuất CSV hoặc in PDF ở trình duyệt.

### DVOR 220 — Time Sync theo giờ Việt Nam

- Nút **Sync.** ở Maintenance › Time Sync đặt đồng hồ thiết bị về giờ hiện tại thay vì chạy lại khoảng ~101 ngày từ giờ huấn luyện cố định; trước đây việc chạy lại kích hoạt automatic logout 60 phút và đăng xuất học viên.
- Bộ đếm đang chờ giữ thời gian còn lại sau khi đồng bộ; Sync có thể lùi đồng hồ. Đồng hồ PMDT/LMI, thanh trạng thái, log và ô From/To của History Log dùng giờ Việt Nam (Asia/Ho_Chi_Minh, UTC+7) bất kể múi giờ trình duyệt. Kiểm tra bằng `tests/dvor220/time-sync.test.ts`.

### DVOR 220 — hiệu chuẩn PMDT (đợt Cam Ranh)

- TX Reading và TX Setpoint tách bảng TX1/TX2, có hộp thoại từng thông số và một ô nhập giá trị tham chiếu. TX Reading sửa số đo CMA/SMA; TX Setpoint đổi hệ số và giá trị đặt hiển thị, không làm đổi tín hiệu phát khi hiệu chuẩn.
- MON Cal tách MON1, MON2 và Frequency. PDC có phép hiệu chuẩn công suất độc lập theo năm đầu ra. Không mô phỏng hiệu chuẩn VSWR sideband: không gán điểm đo và giữ bốn nút ở trạng thái vô hiệu hóa để đối chiếu.
- Initialize và Calibrate tác động trên bộ nhớ chạy; Save lưu đúng mục đang hiệu chuẩn vào bộ nhớ không mất dữ liệu mô phỏng. Kiểm tra luồng và trạng thái bằng các test trong `tests/dvor220/`.

## DVOR 1150A và DME 1119A — nền mục cấu hình bắt buộc

- Các mục đã thêm trong **Giá trị cấu hình bắt buộc** dùng nền sáng đồng màu phần xung quanh, không còn nền xám đen từ editor dùng chung. Chỉ sửa CSS trong khối này của DVOR 1150A và DME 1119A; giữ ô nhập trắng, nút, layout, quyền và logic chấm.

## DME 1119A — sửa toàn bộ luồng soạn tình huống

- Cấu hình ban đầu giữ đủ các giá trị Monitor offsets và cờ bật giới hạn RMS qua edit/blur → export/import → Apply/Restore; không lưu số đo RMS dẫn xuất. Profile cũ thiếu các nhánh bổ sung vẫn đọc được, không sửa snapshot đã công bố. API profile có DTO DME riêng; tab cũ đọc hình dạng cũ và ghi thiếu extension không ghi đè giá trị mới của cùng chủ sở hữu/revision.
- Scenario Parameters mở lại sau native Logoff/Login mà không cần tải lại; giữ quyền website, practice/exam và khóa Local/security của Apply. Viewport hẹp căn trái khung PMDT 900px để toolbar và mép panel tới được bằng cuộn thông thường, desktop vẫn căn giữa.
- Điều kiện đạt bổ sung **Giá trị cấu hình bắt buộc** có editor chọn trường/giá trị kiểu số, boolean, enum hoặc text; evaluator đối chiếu dữ liệu chạy đã Apply, không lấy draft hay trạng thái Normal thay cho đáp án. Tiêu chí vẫn bắt buộc trong bài thay module; từ chối target trùng/sai kiểu/vượt dải/readonly/runtime/không có control native hoặc đòi sửa trường bị khóa.
- Dùng criterion native `configuration-values` để trình đọc cũ từ chối thay vì âm thầm bỏ qua yêu cầu chấm mới; người dùng cần tải lại tab trước mở bài mới. Không nâng semantics bài cũ, không tự publish hoặc đổi điểm đã chấm. Exact value là điều kiện trạng thái, không tự chứng minh quy trình thao tác hoặc độ chính xác RF của hãng.
- Mẫu Word DME được sinh lại từ catalog biểu mẫu hiện tại; không bỏ kiểm tra đầy đủ trường để giữ template cũ.

## DME 1119A — Login trống và Scenario Parameters theo menu

- Login PMDT khởi tạo **User ID / Password trống**; form/User ID `autocomplete="off"`, Password `autocomplete="new-password"`. Xóa cả hai sau OK kể cả sai, Cancel/X; Logoff hoặc tải lại không phục hồi bản nháp. Giữ tài khoản native, khóa ba lần nhập sai, timeout và đăng nhập website độc lập; tiện ích quản lý mật khẩu bên ngoài vẫn có thể bỏ qua gợi ý của trang.
- Giữ bố cục năm phần như DVOR 1150A: **Trạng thái khởi đầu → Lỗi đưa vào → Điều kiện đạt → Chẩn đoán hai bước → Quyền chỉnh sửa của thí sinh**, cùng xem trước và Apply/Restore. Cấu hình ban đầu và quyền sửa dùng chung cây menu DME: RMS Configuration; Transmitters Configuration → Nominal (RTC Parameters/Operation/Power Amplifiers/Ident) và Offsets and Scale Factors → TX1/TX2; Monitors Configuration; Monitor 1/2 Offsets → Integral/Standby.
- Nominal DME vẫn là cấu hình chung, không nhân đôi theo TX; field ID, lựa chọn Open/Restricted, khóa bảo vệ, điều kiện đạt, fault/metadata/import/export và schema giữ nguyên. Các tham số không có control native được tách riêng; không mở thêm quyền native hoặc đổi mô hình RF. Nhóm nền trung tính, thụt cấp rõ; thay đổi baseline chỉ vào bản nháp cho tới Apply Scenario.

## DVOR 1150A — Scenario Parameters theo menu PMDT

- Khối **Giá trị cấu hình bắt buộc** bỏ nền xanh trạng thái, dùng nền trung tính kế thừa panel và chữ tối dễ đọc; giữ nguyên thêm/xóa, chọn tham số, giá trị đích và validation. Chỉ đổi vùng này, không đổi màu trạng thái thiết bị hoặc trình soạn của simulator khác.
- **Quyền chỉnh sửa của thí sinh** nhóm theo đường menu: RMS → Configuration → General/Station; Transmitters → Configuration → Nominal/Offsets and Scale Factors → Transmitter 1/2; Monitors → Configuration → General/Alarm Limits; Monitor 1/2 → Offsets & Scale Factors → Integral/Standby/Test Generator. Tham số kích thích mô phỏng không có control native được tách riêng, không gắn nhầm vào menu cấu hình.
- Nhóm chỉ để tìm kiếm/hiển thị; giữ nguyên từng field ID, checkbox đã chọn, khóa bảo vệ và Open/Restricted, không đổi schema, quyền hiệu lực, cấu hình ban đầu hay điều kiện đạt. DVOR 1150/DME 1119A tiếp tục dùng nhóm cũ khi không truyền đường menu.

## DVOR 1150A — Login PMDT không ghi nhớ tài khoản

- Hộp thoại Login PMDT luôn khởi tạo **User ID / Password trống**, không yêu cầu trình duyệt tự điền tài khoản web. Form/User ID đặt `autocomplete="off"`, Password dùng `autocomplete="new-password"` để tránh lấy mật khẩu đã lưu của website.
- Xóa cả hai ô sau mỗi lần nhấn OK (kể cả sai), Cancel hoặc nút đóng; mở lại sau Logoff hay tải lại trang không phục hồi nội dung đã nhập. Không thay đổi tài khoản/quyền PMDT hoặc đăng nhập website; ứng dụng không lưu bản nháp credential vào storage. Tiện ích quản lý mật khẩu do người dùng điều khiển có thể bỏ qua gợi ý autocomplete của trang.

## DVOR 1150A — thanh tab và nút tăng/giảm offsets

- Nền hàng **Nominal / Offsets and Scale Factors / Integral Monitor Data** dùng `#EDEDED`, không bị màu trạng thái xanh lá ghi đè; giữ nguyên trạng thái/tab chưa khả dụng.
- Mỗi ô offset của cả hai TX có hai nút mũi tên **tăng/giảm thật** tại mép phải, dùng bước/min/max và các lựa chọn của catalog. Hỗ trợ click, Enter/Space và phím lên/xuống; Coarse giữ `0/90/180/270`, Fine giữ bước `0.1°` trong `±45°`. Khóa nút khi thiếu quyền, Remote hoặc kịch bản không cho sửa; chạm biên không vượt dải. Chỉ cập nhật draft, số đo chạy không đổi cho tới **Apply (F7)**.

## DVOR 1150A — ô nhập pha thô đồng nhất bảng offsets

- Carrier / Sideband Phase Offset **Coarse** của cả hai TX dùng ô nhập số với cùng khung spinner và định dạng một chữ số thập phân như **Fine**, thay cho dropdown. Giữ nguyên bốn vị trí hợp lệ `0/90/180/270`, khóa quyền/scenario và draft → Apply; không đổi công thức hoặc phạm vi hiệu chỉnh.

## DVOR 1150A — nền thanh tab Monitor Configuration

- Nền thanh tab **General / Alarm Limits** dùng cố định `#EDEDED`, không bị quy tắc màu ô trạng thái ghi đè; giữ nguyên màu active/inactive và thao tác của hai tab. Chỉ áp dụng thanh tab Monitor Configuration của DVOR, không đổi tab dữ liệu/offset hoặc DME.

## DVOR 1150A — cấu hình hiệu lực và mục tiêu kịch bản

- Transmitter **Nominal dùng chung hai TX**; đủ **21 offset/scale factor mỗi TX** vẫn tách riêng. Các ô native thao tác qua draft → **Apply (F7)** → số đọc/trạng thái tương ứng; chưa Apply không đổi giám sát. Parameters editor cũng giữ mirror và policy của cả hai TX, không dùng đường setter để vượt khóa.
- Monitor General phân loại **Primary/Secondary là mức cảnh báo**, không phải Monitor 1/2. Primary đỏ, Secondary vàng; AND cần hai CCA báo **cùng nguồn**, OR cần một CCA. Timer shutdown/No Ident/Continuous Ident chạy từ clock của PMDT đang mở; bỏ qua thời gian Bypass, reset khi Apply lại, chuyển máy dự phòng hoặc shutdown nếu không có máy khả dụng. Clock dừng trong Ôn tập đang tải, đang nộp hoặc đã nộp; không đổi configuration/evidence sau khi bài bị khóa. Công suất Transmitter Data không còn phụ thuộc calibration MON1.
- Monitor 1/2 có **12 Integral + 3 Standby + 5 Test Generator/Certification mỗi MON** theo Figure 3-44. Standby đo TX trên Load; hiệu chỉnh TG chỉ đổi đường thử đúng MON, không đổi nguồn phát. Các ô blank của manual giữ blank, không tạo tham số power/frequency TG giả.
- Keyer được chỉnh ở Nominal; khi xem Transmitter Data, giám khảo có thể mở bảng trạng thái/đầu vào/đầu ra riêng ngoài PMDT. Stimulus external signal/contact/decoded-ident/shutdown-cause là quan sát runtime riêng của giám khảo, không ghi profile và không cho học viên sửa. Bắt đầu/khởi động lại, Apply Scenario hoặc Restore Scenario xóa stimulus của cả hai TX trong cùng cập nhật baseline; ô nhập stimulus đang mở cũng reset theo run mới, không giữ mã ident từ lượt trước. Thiếu tín hiệu quan sát không đồng nghĩa mất tín hiệu; shutdown/restart chỉ hiển thị **request**, không giả lập waveform, thời gian phát hiện hoặc tự khởi động RF chưa được xác minh.
- Scenario Parameters và trình soạn từng bước có **Giá trị cấu hình bắt buộc** từ catalog kiểu đúng: Nominal, toàn bộ offsets/scales, monitor limits/timers/routing/antennas, Integral/Standby/TG calibration và TG setup. `successCriteria.configurationValues` tùy chọn giữ schema v1 và snapshot cũ; `change-applied` cần chuỗi Apply đúng field/baseline/running, timestamp/sequence và scope module/kịch bản/run ID được gắn ngay khi thao tác. Technical grading và feedback dùng chung proof; trạng thái cuối đúng hoặc nhãn Apply chung không đủ. Lượt mới/Restore xóa proof cũ và thời gian bảo vệ tích lũy; reload chỉ khôi phục run đã lưu đúng scope. AI replay kiểm cả điều kiện cho phép thao tác native và giữ mọi yêu cầu khi rút gọn DTO review.
- **Giới hạn công khai:** 8 calibration offsets (%/dB) và 3 TG setup (Ident Control, Audio Modulation/Frequency) chỉnh/lưu/đọc được nhưng **stored-only** vì chưa có hàm detector/hiệu chỉnh được nguồn xác minh. Không cộng % vào W hoặc dB vào VSWR; không gọi setting readback là khôi phục RF. UI, form và capability AI đều mang notice. Các công thức huấn luyện hiện có không phải chứng nhận đặc tính hãng.
- Profile cũ và tab còn mở dùng representation legacy; client mới thương lượng `X-CNS-Simulator-Config-DTO`. PUT của tab cũ giữ các extension không nhìn thấy trong transaction có khóa dòng/revision, không xóa ngầm cấu hình mới. Đường POST/PUT/GET được kiểm qua PostgreSQL cô lập, gồm JSONB history, revision cạnh tranh và bảo toàn backup; không dựa riêng vào DB mock. Không migration hoặc sửa publication đã xuất bản.
- Build/test/Chromium có cửa sổ chạy trên **instabox-ci, box 1, Node 24.22.1**. Kiểm thử theo từng ô gồm handler thật, draft/Apply/discard/reset, TX/MON isolation, guards và desktop/mobile; harness dùng fixture auth/route riêng, không thay thế QA đăng nhập production. Evidence CI/release được lưu riêng, manual không vào Git/image. Xem [hợp đồng cấu hình](docs/simulators/dvor-1150a-configuration-requirements.md).

## Lighthouse: tải trang chủ và trợ năng

- Preload responsive ảnh hero được phát ra ngay ở AppShell, trước session boundary; dùng `getImageProps` cùng `srcSet`/`sizes` với ảnh hiển thị và `fetchPriority="high"`. Ảnh không còn phải đợi các consumer sau gate hydrate mới được phát hiện. Không đưa nội dung riêng tư ra ngoài gate, không đổi ảnh/crop/kích thước, engine hoặc chấm điểm.
- Carousel dùng nhóm các nút chọn `aria-pressed` và một vùng chi tiết có ID ổn định, không dùng `tablist` chứa lẫn link hành động. Giữ chuyển thiết bị bằng nút, bàn phím, wheel/drag và các link simulator/sơ đồ khối.
- Logo đỏ/xanh có màu theo nền tối/sáng với tương phản tối thiểu 4.5:1; tên trợ năng của thương hiệu/tài khoản bao gồm nội dung nhìn thấy. Không đổi bố cục hoặc quyền điều hướng.
- Regression gồm axe `aria-required-children`/`aria-required-parent`, liên kết `aria-controls`/`aria-labelledby`, tương phản, nhãn và SSR preload khi consumer riêng tư vẫn bị chặn. Release cần Node 24 lint/typecheck/full suite/build, đọc lại deployment/health và Lighthouse trên URL đã đăng nhập; điểm Lighthouse không thay thế kiểm tra nghiệp vụ.

## Hiệu chỉnh vít Sideband DVOR 1150A — phiên 23/10/2026

- Chọn đúng module trên cabinet/schematic rồi bấm vít **R1–R6**; Enter/Space mở, hai nút xoay cập nhật tức thời vít/tua-vít và số đo. Dialog native giữ focus, đóng bằng vùng ngoài, Escape hoặc ×. State tách theo **1A4A1, 1A4A2, 1A4A6, 1A4A7** và từng vít; giữ khi đóng/mở hoặc đổi module trong trang, reset khi rời/tải lại trang. Không ghi engine RF, store kỳ thi, evidence, server hay điểm.
- **R3/R6 PWR ADJ — hiệu chỉnh sau QA:** mini **WATTMETER** đo công suất thực của mô hình tách biệt, thang **0–5 W**, mặc định/tham chiếu tại 0° là **2,50 W**. Thuận chiều tăng/ngược chiều giảm; quy ước huấn luyện được duyệt **10 vòng toàn dải**, **0,5 W/vòng**, góc tích lũy **−1800°…+1800°**, `P = 2,5 + góc/720` W. Có bước **Tinh · 15° / Thô · 1 vòng**, số vòng tính từ vị trí chuẩn; chặn cả góc và công suất tại biên nên đảo chiều có hiệu lực ngay. Không phải dải vận hành, số vòng vít thực hoặc hàm truyền của hãng.
- **R2/R5 PWR CAL:** mini **PMDT Transmitter Data → Power**, giao diện cửa sổ xám cổ điển và ô số lõm, hiển thị đủ **SB1–SB4 của cùng TX** (ban đầu đều 2,50 W), không wattmeter hay một số CAL chung. Catalog sơ đồ xác định **1A4A1 → TX1 SB1/2; 1A4A2 → TX1 SB3/4; 1A4A6 → TX2 SB1/2; 1A4A7 → TX2 SB3/4**. R2 hiệu chỉnh kênh trên SB1/SB3, R5 kênh dưới SB2/SB4. `PMDT = P thực của ADJ tương ứng × (1 + góc CAL/900)`. CAL chỉ thay số đọc đúng hàng, **không đổi wattmeter/công suất thực**; ADJ thay công suất thực và số đọc PMDT theo hệ số CAL đã giữ. Tham chiếu wattmeter trong CAL luôn theo ADJ, không cố định 2,50 W; không ảnh hưởng kênh/TX khác. Mini PMDT chỉ chiếu state của trang sơ đồ, không dùng hoặc ghi store PMDT/engine chung.
- **CAL và PHS có thang riêng ±180°, bước 15°**, không bị mở rộng theo vít ADJ nhiều vòng; hệ số CAL giữ 0,8–1,2, vì vậy số PMDT có thể khác thang wattmeter. **R1/R4 PHS OFFSET:** giữ Mean Phase Control Voltage **TP4/TP10**, `6 + góc/45` VDC, dải minh họa **2–10 VDC**; không đổi công suất. Chiều tăng/tỷ lệ CAL/PHS chỉ là quy ước đào tạo, không đặc tính hãng; không suy ra pha RF, trạng thái khóa vòng hoặc đổi dạng sóng TP2/TP8 thành điện áp DC giả.
- Nguồn đối chiếu: `tailieu_dvor1150A_selex.pdf`, Model 1150A Rev. E (March 2012), **Table 3-14, trang in 3-74/PDF 192** ghi R3/R6 “Clockwise increases power.” R1 dùng TP5 0.9 VDC với TP4 2–10 VDC; dòng R4 ghi **TP7** 0.9 VDC với TP10 2–10 VDC (giữ nguyên TP7 theo bảng, không tự sửa thành TP11). Các giá trị này là tham chiếu alignment, không phải số đo vòng khóa được UI chứng minh. **§6.4.6, trang in 6-10/PDF 210** dùng wattmeter phần tử **5 W**, chỉnh PMDT khớp máy đo ngoài **±10%**; không suy từ phần tử 5 W ra giới hạn vận hành chính thức hoặc tỷ lệ W/vòng. Không đưa manual riêng tư vào Git.
- QA sửa đổi chạy **chỉ trên instabox-ci, Node 24.22.1**: RED power 2 test thất bại đúng baseline 3 W cũ → GREEN; RED UI thiếu PMDT bốn hàng/bước thô và biên theo loại → GREEN **20/20 test tập trung**. Full **239 file / 2374 test passed, 0 failed, 0 skipped**, có PostgreSQL 17 cô lập; lint **25,612 s**, typecheck **2,463 s**, full tests **93,032 s**, Next build **35,809 s**, tạo **93/93** trang. Lần full đầu gặp race test ADS-B đọc `shell.scenario.id` trước readiness; chỉ sửa assertion đợi đúng payload, giữ mọi kiểm tra và không đổi logic ADS-B, rồi chạy lại toàn bộ pipeline. PostgreSQL test đã dừng, cache/evidence được giữ.
- Chromium harness **19,480 s**, đạt **1440×1000, 390×844, 320×568**: native modal/focus-return, Enter/Space, Escape/click ngoài, đủ tám kênh trên hai TX, CAL không đổi wattmeter, ADJ truyền qua CAL đã giữ, bước tinh/thô, biên và đảo chiều ngay, không tràn ngang/page error/request ghi. PMDT mini cũng được kiểm tra bố cục/màu caption và chụp ảnh. Suite cũ vẫn có warning `act(...)`/log lỗi dự kiến của negative tests; không tắt hay bỏ test. Đây là kiểm thử component tách biệt, không thay thế QA route đăng nhập production. Chưa commit/push/deploy hoặc Docker build trong đợt triển khai source này; parent phát hành exact candidate riêng.
- Kiểm thử tập trung: `tests/vor/sideband-adjustment.test.tsx` (tương tác thật qua DvorBlockDiagram), `tests/vor/sideband-adjustment-model.test.ts`; browser harness `node scripts/verify-sideband-browser.mjs` dùng component thật và CSS thật, Next Image không tối ưu trong harness. Chạy Node 24 trên **instabox-ci**, không chạy tác vụ nặng trên Oracle. Harness không thay thế QA route Next.js đã đăng nhập/production.

## Hiệu năng ảnh và mở simulator

- Bản standalone phải chứa native binary/libvips của Sharp (`outputFileTracingIncludes` chỉ thêm `node_modules/@img/sharp-*`). Docker runner chạy `scripts/verify-image-runtime.mjs` với quyền `nextjs` ngay khi build: phải resize thật và xuất WebP, không chỉ `require` hoặc health HTTP200.
- Ảnh catalog dùng cùng tài sản/metadata cũ nhưng URL có `imageRuntime=1` để tránh bản PNG gốc đã bị optimizer lỗi lưu cache immutable. Không thay ảnh, crop, màu sắc hay dữ liệu thiết bị. Kiểm tra ảnh qua `/_next/image` bằng MIME, kích thước sau decode, số byte và `naturalWidth` trên trình duyệt; HTTP200 đơn lẻ không chứng minh tối ưu thành công.
- Nút **Mở simulator** bắt đầu điều hướng ngay trong click handler, bỏ timer trang trí 1 giây; giữ trạng thái đang mở và khóa click trùng. Không sửa engine/store/chấm điểm hoặc khởi tạo dữ liệu.
- Kiểm tra local: `npm run build` rồi `node scripts/verify-image-runtime.mjs .next/standalone`; release vẫn cần ảnh thực trên web live và kiểm tra điều hướng desktop/mobile.

## Giao diện gọn

- Áp dụng nguyên tắc **“Tránh các nhãn phụ và mô tả không cần thiết. Hãy để bố cục tự giải thích.”** ở trang chủ, catalog Simulator/Kịch bản/Ôn tập và trình tạo kịch bản. Bỏ nhãn `ready`, phân loại lặp, mô tả catalog và hướng dẫn hiển nhiên; dùng hành động **Mở simulator**, **Mở kịch bản**, **Vào ôn tập**.
- Giữ nhãn biểu mẫu, điều khiển/keyboard, cảnh báo/lỗi, quyền truy cập và ranh giới **chưa xuất bản**. Không thay engine, store, barem, snapshot, dữ liệu hay logic chấm thi.

## Màn hình Ôn tập ba cột

- Bài đang làm của sáu thiết bị dùng bố cục desktop **1 : 2,5 : 1**: trái mô tả đầy đủ tình huống; giữa simulator native; phải Hướng dẫn giải, nút **Bước 2 · Xác định phần cứng** và một nút **Nộp bài ôn tập**. Mobile xếp dọc, simulator cuộn trong khung; không thu nhỏ chữ/điều khiển native.
- Bước 2 dùng gate/bằng chứng native của từng kịch bản. MOPIENS DVOR 220/DME 320 chưa có bước chọn phần cứng native nên nút báo rõ chưa hỗ trợ; không mô phỏng giả thay card. ADS-B mở đúng QCMS/Terminal của snapshot Ôn tập, không mở lab terminal độc lập hoặc hydrate catalog nháp. Lựa chọn phần cứng chỉ lưu vào lượt làm, không tự nộp.
- **Nộp bài** lưu một lần và hiển thị nhận xét kỹ thuật. Làm lại tạo lượt mới độc lập.

## Phân loại thư viện ngay trong bảng kịch bản

- Bỏ bảng “Cài đặt thư viện” riêng; từng dòng bảng Kịch bản có hai cột gọn **Ôn tập** và **Kiểm tra**, checkbox tiêu đề chọn tất cả có tooltip/nhãn hỗ trợ truy cập. Có thể chọn một hoặc cả hai. ADS-B ánh xạ ID legacy sang UUID nguồn canonical, không gửi nhầm ID hiển thị.
- Tích/bỏ tích hoặc chọn tất cả tự lưu ngay bằng delta `PATCH`, không nút Apply. Chỉ thêm/gỡ các ID vừa chọn; giữ nguyên membership, định nghĩa, rubric và assignment của bài đã xuất bản khác, kể cả nguồn đã lưu trữ. Khóa thao tác khi đang tải/lưu, gửi revision thư viện, đọc lại server sau lưu và phục hồi trạng thái thực khi lỗi/xung đột; không tự retry ghi khi kết quả mạng chưa rõ.

## Sửa tương phản ô đăng nhập

- Hai ô tài khoản/mật khẩu dùng nền trắng đục, chữ và con trỏ màu xanh đen; màu ký tự, dấu che mật khẩu và WebKit text fill không còn phụ thuộc theme của trang. Icon và nút hiện/ẩn mật khẩu dùng màu tối, focus viền xanh rõ.
- Chỉ đổi giao diện input; giữ nguyên autocomplete, che/hiện mật khẩu và luồng xác thực.

## Tạo và sửa kịch bản theo từng bước

- Ở **Kịch bản**, chọn thiết bị → **Tạo kịch bản**. Để sửa, bấm tên bài → **Sửa từng bước**; vẫn có **Sửa nhanh** và tải JSON. Lưu nguồn không tự thay đổi thư viện Ôn tập/Kiểm tra, bài thi đã cấp hay kết quả đã nộp. Bản sửa kiểm tra đúng dòng và phiên bản, không tự tạo lại bài đã bị xoá.
- DVOR 1150, DVOR 1150A, DME 1119A, DVOR 220 và DME 320 dùng bốn bước **Đề bài → Trạng thái ban đầu → Đáp án & chấm điểm → Xem lại**. Có thể bắt đầu từ cấu hình chuẩn hoặc mẫu của đúng simulator. Trình soạn ưu tiên tham số khác cấu hình gốc, gợi ý giá trị đích ở các thiết bị hỗ trợ, kiểm tra trước khi lưu. Mốc gợi ý thuộc cấu hình mô phỏng, không thay thế tài liệu hãng. Xem trước không chứng minh đã thực hiện được mọi lời giải.
- Ba thiết bị SELEX hỗ trợ **Chỉ PMDT** (không cần xác nhận phần cứng) và **PMDT + phần cứng** (phải chọn màn hình cần kiểm tra và vị trí lỗi trong danh mục thiết bị). Thí sinh thực hiện các yêu cầu trên PMDT rồi chọn đúng khối trên sơ đồ/tủ khi đề yêu cầu. Giám khảo đối chiếu tiêu chí bắt buộc, minh chứng và vị trí đã chọn; trạng thái khôi phục chỉ để tham khảo nếu phải thay khối. MOPIENS giữ luồng phần mềm. ADS-B có liên kết tạo/sửa vào trình soạn 5 bước với gợi ý theo cảm biến, vai trò, chuỗi thao tác và phần cứng tuỳ chọn.
- Không sử dụng AI khi soạn. Các API `scenario-jobs` và `scenario-authoring` cũ trả HTTP 410. Giữ nguyên dữ liệu lịch sử.
- Kiểm thử: `tests/components/guided-*` kiểm tra tạo, sửa, đổi chế độ, quyền chỉnh giá trị dùng chung, lỗi phiên bản, kiểm tra và mở lại các mẫu. Các suite `tests/scenario-exams`, `tests/components/selex-practice-workspace*`, `tests/api/ai-scenario-retirement*` kiểm tra minh chứng, trình bày và đóng API cũ.

### Nhận xét kỹ thuật sau nộp bài

- Counts như **4/6** từ bước bắt buộc của rubric versioned và bằng chứng native có thứ tự, không do LLM đếm hay suy từ số alarm. Tách bước đúng/thiếu/sai/chưa đủ bằng chứng, điều chỉnh ngoài phạm vi và thao tác lặp. Trạng thái cuối đúng không tự chứng minh quy trình; bài lịch sử thiếu rubric/log giữ **UNVERIFIED** thay vì dựng lại đáp án từ nguồn mới.
- Snapshot nguồn/rubric được đóng băng khi xuất bản/assignment/bắt đầu thi và khi nộp Ôn tập. Sửa nguồn chỉ làm rubric nguồn mất hiệu lực, không thay snapshot cũ. MOPIENS Apply, DVOR220 Helper Apply và DVOR1150 Apply/bypass mới lưu before/after effective, run scope và sequence; log cũ thiếu dữ liệu vẫn đọc được nhưng không coi là bằng chứng mới. Sideband tracking tự tính được đánh dấu riêng với trường người học chỉnh: giữ proof khôi phục nhưng không tự gán thay đổi suy ra thành thao tác dư của học viên.

## Nhật ký phiên 20/10/2026 — gia cố kỳ thi PostgreSQL

- Tái hiện trong PostgreSQL 17 cô lập: các RPC lưu thí sinh/giám khảo/điểm gọi `public.current_app_role()` chưa tồn tại; bổ sung migration **0014** chỉ thêm resolver, không sửa 13 migration đã áp dụng hoặc dữ liệu bài thi.
- Resolver lấy role từ user đang hoạt động qua actor UUID transaction-local, mặc định từ chối khi không có actor hợp lệ. Helper server-only lấy actor từ phiên xác thực, dùng cùng client/transaction cho RPC và trigger; không nhận role/admin từ trình duyệt và không lưu role vào session connection.
- Sửa tham số JSONB của bộ đề, phân môn và giám khảo: serialize JSON rõ ràng thay vì để node-pg chuyển JavaScript array sang PostgreSQL array.
- Bổ sung kiểm thử SQL thật cho luồng kỳ thi legacy, bảo toàn evidence/điểm 0/retry/hồ sơ đã lưu trữ, từ chối tài khoản không đủ quyền và cách ly actor giữa commit/rollback/kết nối đồng thời. Suite code-based hiện có cũng chạy với database kiểm thử thật, không dùng DB production.
- Đồng bộ `.node-version` về Node 24 theo CI và Dockerfile. Chi tiết release/migration an toàn tại `database/README.md`; **đã phát hành bản `3b590ad` với migration 0014 và production health được xác minh**.
- Kiểm tra trên Node 24.22.0: lint, typecheck và production build đạt; **920 test passed, 0 skipped**, gồm 12 test integration legacy mới và 25 test integration code-based chạy trên PostgreSQL 17 cô lập. Không coi đây là xác minh browser production hoặc bằng chứng mọi rủi ro vận hành đã hết.

## Nhật ký phiên 19/10/2026 — rà soát Light Gray Mode

- Sửa `/simulator` và `/simulator/` dùng light theme; trang chủ và các màn hình thiết bị `/simulator/*` tiếp tục dùng dark theme. Thêm test chuyển route để tránh tái phát lỗi nền tối của catalog.
- Thay dòng chữ chờ tải trong `ScenarioLibraryControls` bằng 4 hàng skeleton xen kẽ màu, có `aria-busy`, thông báo cho trình đọc màn hình và hỗ trợ giảm chuyển động. Không thay đổi API hay quy trình lưu thư viện.
- Bỏ class `!bg-slate-200`/`!border-slate-400` ghi đè trạng thái checkbox; xác nhận trên trình duyệt nền checked là `rgb(2, 132, 199)` và dấu ✓ hiển thị.
- Khung tiêu đề xem trước terminal và header ADS-B dùng token theme; giữ nền màn hình terminal để mô phỏng thiết bị, không đổi engine hay luồng vận hành.
- Kiểm tra trình duyệt: `/simulator` và `/authoring/dme-320` dùng light theme, nền trang `#f5f7f9`; trang chủ vẫn dark. Trang thư viện local đang không có scenario nên chưa xác nhận trực quan trạng thái tải với dữ liệu thật; bổ sung test dùng response chờ để kiểm tra skeleton và checkbox sau tải.
- Kiểm tra trên Node 24.18.0: `npm run check` đạt toàn bộ lint → typecheck → test → build; 145 file / 883 test passed, 1 file / 25 test skipped; build tạo 86/86 trang. Không coi phiên này là hoàn tất chuyển theme toàn bộ ứng dụng; các màn hình còn lại cần được rà soát riêng.

## 1. Thông tin chung về dự án

### 1.1. Mục đích ứng dụng
- **Mô phỏng chân thực và an toàn:** Giả lập trung thực giao diện PMDT (Selex Model 1150/1150A, Mopiens), LMI, QCMS, terminal bảo trì SA/MA và sơ đồ khối phần cứng tương tác. Môi trường hoạt động hoàn toàn cục bộ/container độc lập, không kết nối thiết bị thật và không mở phiên SSH/serial vật lý ra ngoài.
- **Phục vụ đào tạo & sát hạch kỹ thuật viên:**
  - *Dành cho Giám khảo:* Thiết lập kịch bản sự cố (fault injection), cấu hình dung sai và đáp án tham chiếu, tổ chức bộ đề, quản lý kỳ thi chính thức và chấm điểm dựa trên bằng chứng kỹ thuật.
  - *Dành cho Học viên:* Luyện tập quy trình kiểm tra tham số, thao tác chuyển đổi chế độ, sửa chữa hư hỏng theo whitelist quy định, ghi nhận bằng chứng thao tác và nộp bài đánh giá.
- **Tài khoản ứng dụng:** Hệ thống quản lý tài khoản nội bộ trên PostgreSQL với vai trò `admin`, `teacher`, `student` (không phải chỉ hai tài khoản cố định). Authoring UI hiện dành cho admin; teacher authoring API vẫn có rollout flag và kiểm tra tài nguyên. Tài khoản terminal bên trong bài mô phỏng chỉ là dữ liệu của kịch bản đào tạo, không phải tài khoản hệ thống.

### 1.2. Công nghệ ứng dụng
- **Giao diện & Ứng dụng (Frontend):**
  - Framework: Next.js 16.2.11 (App Router, kiến trúc standalone output tối ưu container Docker).
  - Thư viện hiển thị: React 19.2.4, TypeScript 5, Tailwind CSS 4, Motion (micro-animations), Geist Font và Phosphor Icons.
  - Phong cách thiết kế: workspace Light Gray qua token; trang chủ/màn hình thiết bị giữ dark và giao diện PMDT/LMI cổ điển.
  - Quản lý trạng thái client: Zustand 5 quản lý store độc lập cho từng simulator và phiên thi.
- **Cơ sở dữ liệu & Xác thực (Backend):**
  - Database: PostgreSQL 17 self-hosted container trên máy chủ Oracle Cloud VM ARM64.
  - Data Access & Session: Node-pg connection pool server-only, xác thực phiên qua cookie HttpOnly (`cns_session`, `SameSite=Lax`, `Secure` trên production, TTL 12h).
  - Schema & Migration: Hệ thống migration SQL portable (`database/migrations/`, hiện đến `0015`), quản lý version và checksum chặt chẽ.
- **Công cụ kiểm thử & Đồ thị tri thức:**
  - Vitest, React Testing Library, Playwright (E2E) và CodeGraph CLI (quản lý đồ thị phụ thuộc mã nguồn).

### 1.3. Repository ứng dụng & Nguồn phát triển
- **Repository phát triển mặc định:** [`nhhaituhpy-hue/cns-simulation`](https://github.com/nhhaituhpy-hue/cns-simulation), nhánh `main`.
- **Tài khoản phát triển:** `nhhaituhpy-hue`.
- **Remote Git local:** `deploy` (`https://github.com/nhhaituhpy-hue/cns-simulation.git`) là đích fetch/push mặc định. Remote `origin` cũ được giữ lại chỉ để tương thích/lưu trữ.

### 1.4. Khởi chạy trên máy cục bộ (Local Development)
```bash
# Cài đặt thư viện phụ thuộc
npm ci

# Cấu hình biến môi trường cục bộ (.env.local)
DATABASE_URL=postgresql://cns_simulator:<password>@127.0.0.1:5433/cns_simulator
DATABASE_POOL_MAX=5
DATABASE_SSL=false
SESSION_COOKIE_NAME=cns_session
SESSION_TTL_HOURS=12

# Khởi chạy PostgreSQL local (Docker Compose) và chạy migration
npm run db:dev:up
npm run db:migrate

# Chạy ứng dụng chế độ dev (mở http://localhost:3000)
npm run dev
```

---

## 2. Quy tắc thay đổi, tự động deploy và kiểm thử production

### 2.1. Quy trình phát triển và thay đổi mã nguồn (Workflow)
1. **Lập kế hoạch trước khi lập trình:** Mọi yêu cầu thay đổi giao diện, cấu trúc component hoặc logic nghiệp vụ đều phải lập kế hoạch ngắn gọn (phân tích, phạm vi ảnh hưởng, giải pháp), chờ người dùng duyệt trước khi sửa file.
2. **Kiểm tra cục bộ có trọng tâm:**
   - *Thay đổi liên quan đến Logic/Engine:* Chạy file test bị ảnh hưởng trực tiếp (ví dụ: `npx vitest run tests/vor/`) và chạy `npm run build` để kiểm tra biên dịch và kiểu dữ liệu TypeScript.
   - *Thay đổi chỉ liên quan đến UI/CSS/tài liệu tĩnh:* Không chạy toàn bộ bộ test tự động (`npm run test:run`) để tiết kiệm thời gian và tài nguyên.
3. **Cập nhật tài liệu & Commit chuẩn hóa:** Cập nhật nhật ký vào `README.md`, sau đó thực hiện đúng 1 lần:
   ```bash
   git add .
   git commit -m "<type>(<scope>): <short description>"
   git push deploy main
   ```

### 2.2. Cơ chế Tự động Deploy trên Dokploy
- Repository liên kết trực tiếp với Dokploy cài đặt trên máy chủ **Oracle Cloud VM ARM64**.
- Mọi commit push lên nhánh `main` của repository phát triển mặc định `nhhaituhpy-hue/cns-simulation` qua remote `deploy` sẽ **tự động kích hoạt webhook của Dokploy**.
- Dokploy tự động build Docker image theo multi-stage `Dockerfile`, khởi động lại container `cns-simulator-web` và kết nối với PostgreSQL 17 private cùng bind mount lưu trữ `/data/cns-simulator-storage`.

### 2.3. Quy tắc kiểm thử trực tiếp trên Production
- **Không yêu cầu môi trường dev trung gian:** Môi trường phát triển cục bộ không duy trì toàn bộ cơ sở dữ liệu và kịch bản thực tế. Do đó, **sau khi commit được push và Dokploy hoàn tất quá trình tự động deploy, việc kiểm tra chức năng, tính đúng đắn của dữ liệu và giao diện thực tế sẽ được tiến hành trực tiếp trên môi trường Production (Live URL)**.
- **Quy trình xử lý sự cố:** Nếu phát hiện lỗi trên production:
  1. Kiểm tra log container trực tiếp trên bảng điều khiển Dokploy.
  2. Xác định nguyên nhân gốc rễ (root cause) cục bộ, tái hiện và kiểm tra fix có trọng tâm.
  3. Commit và push bản vá lên `deploy/main` để Dokploy tự động deploy lại.

---

## 3. Quy tắc xây dựng bộ công cụ Simulation bám sát tài liệu

### 3.1. Nguồn tài liệu kỹ thuật bắt buộc
Mọi hành vi mô phỏng, công thức toán học, giao diện điều khiển, dải tham số và quy luật cảnh báo của từng simulator bắt buộc phải đối soát tuyệt đối với các tài liệu kỹ thuật gốc trong thư mục `C:\Test\cns-simulator\doc\`:
- **SELEX DVOR 1150A:** `doc/DVOR1150A/571150A-0002E.pdf` và các ảnh chụp màn hình PMDT thực tế tại đài trạm.
- **SELEX DVOR 1150:** `doc/DVOR1150/DVOR 1150.pdf` (đặc biệt mục 3.4 PMDT và quy trình Integral Monitor Bypass).
- **SELEX DME 1118A/1119A:** `doc/DME1119A/1119A-0001M.pdf`, `571118A-0001 Rev. M` và Table 9-5 (Channel Allocation).
- **MOPIENS 220 DVOR:** `doc/DVOR220/220 DVOR Tech Manual 20240320.pdf` và bộ ảnh tham chiếu giao diện khai thác Cam Ranh.
- **MOPIENS 320 DME:** `doc/DME320/310320_DME_Tech_Manual 2022-12-19.pdf`.
- **ADS-B Sensor:** QCMS User Manual, Sensor SA/MA User Manual, Quadrant Hardware & Installation Guide V1.5.

### 3.2. Nghiêm cấm bịa đặt công thức và logic RF
- **Không tự sáng tác hành vi kỹ thuật:** Nghiêm cấm tự nghĩ ra các công thức RF, tự đặt dải đo, hoặc tùy tiện thay đổi thứ tự ưu tiên cảnh báo không có trong tài liệu.
- **Thứ tự ưu tiên nguồn sự thật:**
  1. *Ảnh chụp màn hình PMDT/LMI đang khai thác thực tế tại các đài trạm.*
  2. *Sổ tay kỹ thuật (Technical Manual) chính thức của nhà sản xuất.*
  3. *Quy ước mô hình đào tạo (Training Model Assumptions) đã được thống nhất.*

### 3.3. Nguyên tắc làm rõ khi tài liệu chưa đầy đủ
- Khi gặp tham số hoặc quy trình không được manual lượng hóa rõ (ví dụ: công thức nội suy suy giảm nhánh, quan hệ nhiệt độ - quạt làm mát, thuật toán voting đặc thù), **TUYỆT ĐỐI KHÔNG tự suy đoán hay giả lập giá trị ngẫu nhiên**.
- **Phải dừng lại và hỏi kỹ ý kiến người dùng** để thống nhất quy ước đào tạo. Mọi quy ước bắt buộc phải được ghi rõ trong mã nguồn (dưới dạng hằng số/comment chuẩn hóa) và cập nhật vào tài liệu dự án.

---

## 4. Kiến trúc dự án & Các Route chính

### 4.1. Cấu trúc thư mục mã nguồn
```text
cns-simulator/
├── database/migrations/  # SQL migrations PostgreSQL portable; không sửa bản đã áp dụng
├── doc/                  # Sổ tay kỹ thuật, manual gốc của các thiết bị (gitignored)
├── public/               # Tài nguyên tĩnh, ảnh catalogue, manuals PDF hướng dẫn
├── src/
│   ├── app/              # Next.js App Router (admin, student, simulator, api, login)
│   ├── components/       # Giao diện PMDT Selex, QCMS, Terminal, Sơ đồ khối SVG
│   ├── lib/              # Domain engines (dvor1150a, dvor1150, dme1119a), db, auth
│   ├── modules/          # Registry, devices và Mopiens operations/dvor-220, operations/dme-320
│   └── stores/           # Zustand stores quản lý trạng thái client cho từng simulator
└── tests/                # Bộ kiểm thử Unit, Component, Integration và E2E
```

### 4.2. Kiến trúc dữ liệu cốt lõi (PostgreSQL 17)
```text
PostgreSQL 17
 ├── users / user_sessions                # Tài khoản nội bộ, vai trò, phiên cookie
 ├── scenarios / vor_scenarios / dme_...   # Kịch bản đào tạo và cấu hình mẫu
 ├── exam_sets / exam_papers / exams      # Cấu trúc đợt thi, bộ đề, phân công môn
 ├── exam_candidates / exam_attempts      # Danh sách thí sinh, bài làm và kết quả thi
 ├── user_simulator_configs / _history    # Cấu hình lưu trữ theo người dùng và lịch sử thay đổi
 ├── simulator_scenario_parameters        # Bộ tham số kịch bản độc lập (JSONB schema v1/v2)
 └── simulator_review_scenario_assignments # Tập con kịch bản được giám khảo publish cho Ôn tập
```

### 4.3. Bảng tổng hợp các Route chính

| Phân hệ | Mục đích | Route URL | Mô tả chức năng |
|---|---|---|---|
| **Xác thực** | Đăng nhập & Đổi mật khẩu | `/login`, `/change-password` | Form xác thực PostgreSQL, đổi mật khẩu lần đầu bắt buộc và đổi mật khẩu chủ động |
| **Giám khảo** | Quản trị kỳ thi | `/admin/exams`, `/admin/exam-sets` | Tạo kỳ thi, cấu hình đề thi theo môn, quản lý thí sinh và giám khảo chấm |
| | Trung tâm kịch bản | `/admin/vor`, `/admin/dme`, `/authoring/ads-b` | Quản lý kịch bản nghiệp vụ, chấm điểm bài nộp và xem timeline thao tác |
| | Quản lý Scenario Parameters | `/authoring`, `/authoring/[moduleId]` | Chọn thiết bị trước, rồi import/export JSON, sửa nhanh và quản lý kịch bản riêng theo từng simulator |
| **Học viên** | Vào thi chính thức | `/student/exams` | Thực hiện các kịch bản trong đề thi được phân công theo thời gian thực |
| | Ôn tập Scenario Parameters | `/review/[moduleId]` | Chỉ hiển thị tập con kịch bản đã được giám khảo gắn theo từng thiết bị |
| | Ôn tập tự do VOR/DME | `/student/vor`, `/student/dme`, `/student/ads-b` | Luyện tập thao tác trên simulator và nộp bài thử nghiệm |
| | Ôn tập DVOR 1150 | `/student/dvor-1150`, `/session?id=...` | Luồng danh mục bài tập và phòng thực hành riêng cho dòng máy 1150 legacy |
| **Simulator** | SELEX DVOR 1150A | `/simulator/dvor-1150a` | PMDT Selex 1150A đầy đủ, 12 tham số calibration, failover dual TX |
| | SELEX DVOR 1150 | `/simulator/dvor-1150` | PMDT Model 1150 tối giản theo mục 3.4 manual, Integral Monitor Bypass |
| | SELEX DME 1119A | `/simulator/dme-1119a` | PMDT DME 1119A, Table 9-5, công suất PA/RTC, 8 preset lỗi độc lập |
| | MOPIENS DVOR 220 | `/simulator/software/dvor-220` | PMDT/LMI Mopiens 220, Draft-Running-Flash, rolling average, VSWR 48 anten |
| | MOPIENS DME 320 | `/simulator/software/dme-320` | PMDT/LMI DME 320, 126 kênh X/Y, BITE Self-Test, trễ changeover |
| | ADS-B Sensor | `/simulator/ads-b` | QCMS Dashboard & Terminal SA/MA mô phỏng dòng lệnh hệ thống |
| **Sơ đồ khối** | 5 thiết bị & ADS-B | `/simulator/[thiết-bị]/block-diagram` | Sơ đồ khối tương tác SVG, cabinet front/rear, faceplate module và test points |

---

## 5. Mô tả kiến trúc từng thiết bị & Ma trận tham số

Chi tiết về công thức toán học, ma trận ảnh hưởng Config ↔ Data, cơ chế giám sát/voting và kịch bản bài tập của từng thiết bị được bóc tách và duy trì độc lập trong thư mục `docs/simulators/`:

| Thiết bị | Loại trạm | Phần mềm điều khiển | Tài liệu kỹ thuật chi tiết |
| :--- | :--- | :--- | :--- |
| **SELEX DVOR 1150A** | Đài dẫn đường đa hướng DVOR | PMDT (Portable Maintenance Data Terminal) | [Tài liệu kỹ thuật SELEX 1150A](docs/simulators/dvor-1150a.md) |
| **SELEX DVOR 1150** | Đài dẫn đường đa hướng DVOR | PMDT Model 1150 | [Tài liệu kỹ thuật SELEX 1150](docs/simulators/dvor-1150.md) |
| **SELEX DME 1119A** | Thiết bị đo cự ly hàng không DME | PMDT DME 1119A | [Tài liệu kỹ thuật SELEX 1119A](docs/simulators/dme-1119a.md) |
| **MOPIENS MARU 220** | Đài dẫn đường đa hướng DVOR | LMI / PMDT Mopiens | [Tài liệu kỹ thuật MOPIENS 220](docs/simulators/dvor-220.md) |
| **MOPIENS MARU 320** | Thiết bị đo cự ly hàng không DME | LMI / PMDT Mopiens | [Tài liệu kỹ thuật MOPIENS 320](docs/simulators/dme-320.md) |
| **Module ADS-B** | Trạm giám sát phát sóng tự động | QCMS & Terminal Console VT100 | [Tài liệu kỹ thuật ADS-B](docs/simulators/ads-b.md) |

### 5.1. SELEX DVOR 1150A (PMDT)
- **Ma trận tham số:** Tần số sóng mang Carrier và Sideband; công suất phát quy đổi RF Level ($P_{\text{ref}} = 100\text{ W}$, sàn $-60\text{ dB}$); 4 nhánh Sideband độc lập xác định độ sâu điều chế AM 9960 Hz theo công thức $\frac{1}{4}\sum\sqrt{P_i / P_0}$; góc pha Coarse ($0/90/180/270^\circ$) và Fine ($-45^\circ \dots +45^\circ$).
- **Hệ thống giám sát:** 12 tham số chuẩn hóa (Calibration Offsets & Scale Factors) độc lập trên Mon 1 và Mon 2; cơ chế chuyển đổi tự động Dual TX khi hai Monitor cùng báo động Alarm.
- **Kịch bản & Bài làm:** Định dạng JSON Schema v1; whitelist `studentEditableFieldIds` chống gian lận; lưu vết toàn bộ chuỗi sự kiện `actionHistory` vào database.
- *Xem chi tiết:* [`docs/simulators/dvor-1150a.md`](docs/simulators/dvor-1150a.md)

### 5.2. SELEX DVOR 1150 (PMDT)
- **Ma trận tham số:** Mô hình đơn giản hóa theo Mục 3.4 tài liệu vận hành. Đồng bộ giá trị Nominal giữa TX1 và TX2; hệ số scale công suất độc lập cho từng máy phát. Carrier kéo theo SBO và 4 nhánh Sideband.
- **Hệ thống giám sát:** Bù trừ sai lệch nguồn phát (Monitor Offset); phân cấp Pre-Alarm (vàng) và Alarm (đỏ). Bắt buộc phải kích hoạt **Integral Monitor Bypass** mới được phép Apply cấu hình mới.
- **Kịch bản & Bài làm:** Định dạng JSON Schema v2; kịch bản suy giảm sóng mang + điều chế 9960 Hz và lỗi VSWR anten; lưu trữ theo cặp `module_id + scenario_id`.
- *Xem chi tiết:* [`docs/simulators/dvor-1150.md`](docs/simulators/dvor-1150.md)

### 5.3. SELEX DME 1119A (PMDT)
- **Ma trận tham số:** Bảng phân bổ kênh Table 9-5 (1X–126Y) tự động suy diễn tần số thu/phát, giãn cách xung và độ trễ Reply Delay danh định ($50/56\ \mu\text{s}$). Công suất RTC Target và HPA; tính toán bức xạ hiệu dụng ERP (sàn $-60\text{ dB}$); kiểm soát xung PRF và bộ triệt phản xạ LDES/SDES.
- **Hệ thống giám sát:** 4 công thức tính toán kiểm tra toàn vẹn (Integrity Test); cờ cảnh báo `Need Backup` đỏ khi Apply cấu hình có lỗi; tự động xóa khi chạy RMS Config Backup.
- **Kịch bản & Bài làm:** 8 kịch bản định sẵn chuẩn hóa (sụt công suất, trôi trễ, nghẽn PRF, hỏng HPA, mất Ident, VSWR cao, lệch chuẩn calibration, quá nhiệt buồng máy).
- *Xem chi tiết:* [`docs/simulators/dme-1119a.md`](docs/simulators/dme-1119a.md)

### 5.4. MOPIENS MARU 220 DVOR (LMI / PMDT)
- **Ma trận tham số:** Kiến trúc quản trị 3 tầng cấu hình: **Draft** $\to$ Apply thành **Running (RAM)** $\to$ Profile Save thành **Flash**. Điều chế $\text{AM 9960 Hz} = 150 \times \sqrt{\sum P_{\text{sideband}} / P_{\text{carrier}}}$; công cụ Transmitter Helper với tính năng bám đuổi Sideband Tracking.
- **Hệ thống giám sát:** Bộ đệm trượt trung bình đo lường (2–10 mẫu, chu kỳ 100 ms) chống chập chờn trước khi so sánh ngưỡng; bảo vệ VSWR PDC; chu trình nhiệt quạt làm mát ($40^\circ\text{C}$ bật, $95^\circ\text{C}$ ngắt RF, $80^\circ\text{C}$ khởi động lại). Chế độ khóa `MAINT` tự động đưa Monitor vào trạng thái Effective Bypass.
- **Kịch bản & Bài làm:** Quản lý kịch bản suy giảm công suất RF, sự cố dàn 48 anten và quá nhiệt; khóa quyền ghi vào Flash trong suốt buổi thi.
- *Xem chi tiết:* [`docs/simulators/dvor-220.md`](docs/simulators/dvor-220.md)

### 5.5. MOPIENS MARU 320 DME (LMI / PMDT)
- **Ma trận tham số:** Đầy đủ 252 kênh 1X–126Y theo tiêu chuẩn ICAO Annex 10; công suất đỉnh Peak Power và ERP theo % đặt; lỗi HPA Low Output ghìm công suất về tỷ số 0.4; lỗi RXU kéo giãn trôi $+1.2\ \mu\text{s}$ độ trễ phát đáp.
- **Hệ thống giám sát:** Hai kênh giám sát độc lập trên mỗi Monitor: kênh Executive (giám sát máy On-Air) và Standby (giám sát máy trên tải giả). Trễ hành động `alarmDelayMs`; voting `AND`/`OR` điều khiển timed changeover hoặc shutdown; chức năng BITE Monitor Self-Test.
- **Kịch bản & Bài làm:** Scenario Parameters v1 có preset, preview, import/export JSON, kho `/authoring`, Apply/Restore/End và đánh giá phục hồi qua LMI/PMDT. Bài tập chỉ chạy trong phiên; khóa Profile Save và bảo toàn cấu hình trước bài.
- *Xem chi tiết:* [`docs/simulators/dme-320.md`](docs/simulators/dme-320.md)

### 5.6. Module Giám sát ADS-B (QCMS & Terminal Console)
- **Kiến trúc mô phỏng:** Tái lập môi trường dòng lệnh ký tự ANSI (74 cột) trạm ADS-B Côn Sơn/Cam Ranh và trung tâm QCMS. Phân định rõ hai phân quyền vận hành: `OPERATIONAL` và `MAINTENANCE`.
- **Hệ thống giám sát:** Bảng điều khiển QCMS hiển thị trạng thái cảm biến theo 4 mã màu: Green (bình thường), Yellow (mất dữ liệu tàu bay hoặc RF suy giảm), Orange (quá nhiệt cảm biến $> 55^\circ\text{C}$), Red (mất nguồn AC hoặc đứt mạng LAN).
- **Kịch bản & Chấm điểm tự động:** 10 kịch bản sự cố phần cứng chuẩn hóa; thuật toán quy hoạch động LCS (Longest Common Subsequence) so khớp chính xác từng thao tác dòng lệnh (đúng, sai, thiếu, thừa), đảm bảo tính khách quan tuyệt đối khi thi tuyển.
- *Xem chi tiết:* [`docs/simulators/ads-b.md`](docs/simulators/ads-b.md)

---

## 6. Nhật ký phiên làm việc

### 2026-11-20 — DVOR 1150 PMDT: phát hành DEMO

- Mục phần mềm khai thác trong Simulator mở cùng PMDT tại `/simulator/dvor-1150`; đường thiết bị và mục Kịch bản/Ôn tập hiện tại không đổi.
- Bảng đối chiếu ảnh, phạm vi DEMO và nội dung cần xác minh tại trạm thật nằm trong [fidelity audit](docs/simulators/dvor-1150-fidelity-audit.md).

### 2026-11-20 — DVOR 1150 PMDT: bảo trì

- Monitor Test và Certification lưu kết quả riêng cho từng monitor sau khi hoàn thành; Abort không thay kết quả trước. Ground Check tạo 16 mẫu, đồ thị FFT, và xuất mẫu CSV; đây là phép thử DEMO, không phát lệnh RF.
- Fault Isolation phân biệt On Air với Off Air, có tiến trình và Cancel; Power Up hiển thị kết quả DEMO độc lập. RMS ghi riêng Alarm, Maintenance, Command và Parameter Change; Operational Summary dùng thời gian đường phát trong phiên.

### 2026-11-20 — DVOR 1150 PMDT: vận hành TX và monitor

- Theo Rev. K §2.3.6 và Bảng 3-4, AND cần cả hai monitor báo lỗi, OR cần một; Startup Delay và Shutdown Delay là hai bộ đếm riêng. Bypass vẫn hiện báo động nhưng ngắt đếm; bỏ Bypass bắt đầu đếm mới. Main, Antenna, Load và Off hiển thị riêng; chuyển do lỗi giữ Main, lỗi tiếp ở bộ phát dự phòng đưa cả hai về Off.
- Fault History giữ ba lỗi gần nhất trong phiên và chụp số đo/trạng thái tại thời điểm tác động; không điền dữ liệu giả. Hai tab dùng cùng dấu thời gian. Ident Normal/Off/Continuous không tự chuyển TX.
- **DEMO ASSUMPTION:** sau khi tự tắt chỉ chạy lần khởi động lại điều chỉnh được, trên Main; lần cố định 5 phút chưa đủ điều kiện để mô phỏng. Standby chỉ cho biết đường phát dự phòng; không có số đo standby hay lệnh Hold Commutator.

### 2026-11-20 — DVOR 1150 PMDT: cấu hình RMS

- F7 áp dụng bản nháp vào cấu hình đang chạy; F8 chỉ bỏ thay đổi chưa áp dụng. Config Backup lưu cấu hình đang chạy; Config Restore nạp bản lưu mà không đổi Direct/Local, Integral Bypass hoặc đường phát hiện tại. Khôi phục bài tập là thao tác riêng tại Scenario Parameters.
- Đối chiếu cấu hình Station với bản lưu RMS; mã công tắc S1 theo Bảng 9-3 (kênh 50 kHz). Hai bộ phát hiển thị đúng đường −12 VDC; cảnh báo A/D và nhiệt độ không điều khiển chuyển bộ phát.
- **DEMO ASSUMPTION:** cấu hình hai bộ phát dùng Hot Standby, không mô phỏng lựa chọn Cold Standby. Chế độ ngoại tuyến giữ cấu hình trong phiên; tài khoản huấn luyện vẫn không đưa vào Config Backup.

### 2026-11-20 — DVOR 1150 PMDT: giao diện và quyền truy cập

- Bổ sung kết nối mô phỏng Direct/Modem, đăng nhập phân quyền và đăng xuất khi không hoạt động theo Rev. K §3.4.2.3. Không mở cổng thiết bị hay thực hiện cuộc gọi.
- Đồng bộ menu, thanh trạng thái, phím tắt F5–F8, in PMDT và sao chép bảng RMS Logs. Cấu hình lưu/khôi phục và động cơ mô phỏng thuộc các PR tiếp theo.
- **DEMO ASSUMPTION:** theo Bảng 3-3 và §3.4.2.7.4, chỉ Level 4 thấy Security Codes; sửa tài khoản yêu cầu Direct + Local. Tài khoản huấn luyện chỉ tồn tại trong phiên trình duyệt và không được đưa vào Config Backup ở giai đoạn này.

### 2026-11-20 — DVOR 220 Advanced Control: tinh chỉnh giao diện PR #19

- Antenna Manual: tách marker USB/LSB khỏi button, đặt theo góc trên vòng
  trong (bán kính 30%, vòng anten 44%) để không che số hoặc cắt mép.
  Thêm regression cho cả 48 vị trí; Chrome kiểm tra bounding box không
  overlap/clip ở cả 48 lựa chọn, chụp #1/#13/#25/#37.
- Kiểm tra marker: lint/typecheck đạt (hai warning sẵn có), 167 test
  DVOR 220 đạt; production build đạt.
- Chốt CSS: nút Manual Control/Run đủ chỗ cho nhãn và padding (DOM cả hai
  tab: scrollWidth = clientWidth = 71px); tăng nhẹ Apply, radio và heading
  cảnh báo; pane flex lấp khoảng trống tới Event. Ảnh Chrome 1600×1051 và
  side-by-side cùng chiều rộng workspace đã đối chiếu lại.
- Kiểm tra lượt chốt: lint/typecheck đạt (hai warning sẵn có), 166 test
  DVOR 220 đạt; production build đạt.
- Lượt đối chiếu tiếp theo: cảnh báo hẹp hơn và dịch tâm sang phải, giảm chiều
  cao section/tab/nút, Apply về cột 22% pane với icon xám; scrollbar riêng
  dùng track/thumb thay arrow lớn. Chỉ đổi CSS của trang.
- Kiểm tra lại Chrome hai tab ở 1600×1051; lint/typecheck, 166 test DVOR 220
  và production build đạt.
- Thu gọn cảnh báo, form 60% chiều rộng, tab TX và hàng radio theo CR 12–13;
  Apply có biểu tượng check tròn, cùng cột; hai nút Manual Control/Run cùng cỡ.
- Tab workspace dùng Advanced Control, cây vẫn Advanced Controls như guide.
  Chỉ làm xám heading/radio của TX Main; giữ divider và nút Apply/icon.
- Nền xám và pane viền có cuộn riêng; không đổi chrome PMDT dùng chung.
- Đối chiếu trực quan hai tab bằng Chrome cùng viewport với ảnh nguồn.
- Kiểm tra: lint/typecheck đạt (hai warning navigation sẵn có), DVOR 220
  166/166 test, build đạt; full regression 3149 pass, 213 skip.

### 2026-11-20 — DVOR 220 Advanced Control theo Cam Ranh (thay PR #17)

- Theo quyết định mới, CR 12–13 là chuẩn cho cảnh báo HMI, tab TX1/TX2 và
  năm nhóm điều khiển. Gỡ Certification/Fault Clear khỏi trang; giữ lệnh
  fault-clear của engine và Simulator Tools VSWR.
- IDENT Keying, Sideband Blending và Standby Transmitter Azimuth Emulation
  lưu riêng từng TX ở runtime, kiểm tra quyền Control, ghi Control log và về
  Normal khi System Reset/power-cycle. Không đổi cấu hình Draft/Running/Flash.
- IDENT Off/Continuous trên TX đang phát nối đường đọc/alarm ident1020Hz
  hiện có; timing thực chưa biết, dùng averaging hiện có. Hai điều khiển RF
  còn lại chỉ state/log; không suy đoán hiệu ứng. Manual Control giữ dialog
  48 anten theo TM Fig.4-144; Run mở ground check có ràng buộc local/MAINT.
- Bổ sung kiểm thử UI/engine cho từng TX, quyền, log, reset, snapshot và IDENT.
  Giao diện chưa được kiểm tra trực quan trong trình duyệt.
- Kiểm tra: lint/typecheck đạt (hai warning navigation sẵn có), DVOR 220
  166/166 test; production build đạt; full regression 3149 pass, 213 skip.

### 2026-11-20 — DVOR 220 Advanced Controls theo TM

- Thay console ba tab bằng bốn nhóm thu gọn theo TM: Monitor Certification,
  Antenna Manual, Fault Clear, Automatic Ground Error Check; không áp dụng
  bố cục CR mới. Certification bật/tắt alarm CH.A cả MON1/MON2 theo giới hạn
  đang chạy, không xóa fault không liên quan; IDENT Keyer dùng Draft/Apply.
- Antenna Manual hiển thị 48 anten, chọn cặp đối diện và đảo USB/LSB bằng
  trạng thái cục bộ; Fault Clear gọi lệnh riêng TX. Công cụ VSWR lớp học giữ nguyên.
- Engine chưa dùng identKeyer để tạo alarm Continuous/None; không thêm logic
  alarm hoặc mô hình RF. Đối chiếu và giới hạn được ghi trong audit DVOR 220.
- Bổ sung regression UI cho nhóm, certification, IDENT, latch, anten và VSWR.
  Lint/typecheck đạt (hai warning lint sẵn có), focused DVOR 220 đạt 150/150;
  production build đạt. Giao diện chưa được kiểm tra trực quan trên trình duyệt.
- Full regression: 3132 pass, 213 skip, một lỗi timeout ở kiểm thử heap parser
  AI không đổi trong nhánh này (DOCUMENT_TIMEOUT thay DOCUMENT_RESOURCE_LIMIT);
  chạy lại riêng suite đó đạt 8/8. Không sửa parser ngoài phạm vi.

### 2026-11-19 — Đối chiếu mặt LRU DVOR 220 với manual

- Vẽ lại vị trí tương đối, nhãn và loại đầu đo của các mặt LRU có hình tham chiếu; giữ nguyên ID và hành vi mở tham chiếu phép đo.
- Tách cửa ngoài ASU khỏi trang nội thất; thêm mặt năm BNC của bộ chia 1PD1, không tự gán thứ tự nhánh.
- Xem [phạm vi đã sửa và các điểm cần ảnh xác minh](docs/simulators/dvor-220-manual-fidelity-audit.md#tình-trạng-sau-đợt-sửa-mặt-thiết-bị).

### 2026-10-19 — Dựng harness giao diện (component playground) để chỉnh sửa UI

- Bổ sung route dev `/playground` liệt kê toàn bộ component trong `src/components` (225 file), nhóm theo thư mục, có tìm kiếm và xem source.
- Preview component best-effort qua dynamic import (`@/components/<path>`) bọc trong Error Boundary; hiển thị lỗi import/render thay vì crash.
- API `/api/playground/source` trả nội dung file (chỉ dev hoặc `PLAYGROUND_ENABLED=true`).
- Gỡ bỏ yêu cầu đăng nhập cho `/playground` trong môi trường dev (cập nhật `src/proxy.ts`) để thuận tiện chỉnh sửa UI.
- Gate an toàn: playground và source API tự tắt trong production trừ khi `PLAYGROUND_ENABLED=true`.
- Kiểm tra: `npm run lint` (0 lỗi), `npm run typecheck` (0 lỗi), `npm run build` (thành công).

- Đồng bộ triệt để hệ thống Design Tokens cho trang Ôn tập ADS-B (`/student/ads-b`):
  - **Khung giao diện & Điều hướng ([`page.tsx`](file:///C:/Test/cns-simulator/src/app/student/ads-b/page.tsx), [`student-dashboard.tsx`](file:///C:/Test/cns-simulator/src/modules/devices/adsb/student-dashboard.tsx)):**
    - Đưa container trang từ toàn màn hình (`w-full max-w-none`) về khung chuẩn `max-w-[1280px]` căn giữa đồng bộ với các trang thiết bị khác.
    - Bổ sung breadcrumb điều hướng `← Danh sách thiết bị` (`href="/review"`).
    - Khối Header chuẩn 3 tầng typography: Eyebrow `Ôn tập / Thực hành`, H1 26-28px font-semibold text `#E6EDF5`, mô tả dịu mắt `#9AA9BC`, cùng chip pill đếm bài bo tròn `rounded-full border border-white/[0.08] bg-white/[0.05] px-2.5 text-[12px] font-medium text-[#9AA9BC]`.
  - **Bảng kịch bản ôn tập:**
    - Cột STT dạng badge vuông vát góc 6px `size-7 rounded-[6px] border border-white/[0.08] bg-white/[0.04] text-[12px] font-medium text-[#9AA9BC]`.
    - Tiêu đề kịch bản 14px font-semibold text `#E6EDF5`, mô tả ngắn 12px `#9AA9BC`.
    - Mức độ kịch bản chuẩn hóa bằng component `<DifficultyBadge />`.
    - Cột Phạm vi hiển thị rõ số site và cảm biến với icon `MapPin` và `Monitor` xám dịu, số tabular-nums.
    - Cột Thao tác nâng cấp thành nút CTA **"Bắt đầu"** (`ButtonLink` variant primary, size sm) với icon `Play` điền tam giác sắc nét, thay thế nút icon nhỏ trước đây.
  - **Trạng thái nạp ([`student-loading.tsx`](file:///C:/Test/cns-simulator/src/components/qcms/student-loading.tsx)):**
    - Chuẩn hóa skeleton loading về nền tối `#141f2a` và `max-w-[1280px]`, loại bỏ các class `bg-white` gây chói mắt.
- **Kiểm tra chất lượng & Regression Guard:**
  - `npm run lint`: đạt (0 lỗi).
  - `npm run typecheck`: đạt (0 lỗi).
  - Vitest: **144 file / 881 test passed** (100% pass, 0 fail).
  - `npm run build`: biên dịch sản xuất thành công 84 dynamic routes.
  - Đã chụp ảnh xác minh trực quan ở độ phân giải 1440px và 1280px.

### 2026-10-02 — Chuẩn hóa Design Tokens toàn diện cho phân hệ ADS-B

- Đồng bộ triệt để hệ thống Design Tokens (màu sắc HSL tối, typography 3 tầng, border mờ tinh tế, border-radius 6/8/12px) cho toàn bộ phân hệ ADS-B:
  - **Trang quản lý kịch bản ADS-B ([`admin-dashboard.tsx`](file:///C:/Test/cns-simulator/src/modules/devices/adsb/admin-dashboard.tsx), [`page.tsx`](file:///C:/Test/cns-simulator/src/app/authoring/ads-b/page.tsx)):**
    - Container chuẩn `max-w-[1280px]` căn giữa với breadcrumb điều hướng `Danh sách thiết bị` và icon `ArrowLeft`.
    - Header 3 tầng typography chuẩn (Eyebrow: `Kịch bản / ADS-B`, H1 28-32px, text mô tả).
    - Cụm nút hành động chuẩn `ButtonLink`: "Mở giả lập ADS-B" (secondary) và "Tạo kịch bản ADS-B" (primary).
    - Khung bảng `ScenarioListFrame` bo 12px viền mờ `border-white/[0.08] bg-[#141f2a]`, thead viền mờ 6% uppercase tracking 0.06em, STT badge bo 6px, tag mức độ `DifficultyBadge` (hỗ trợ cả easy/medium/hard).
    - Cột quy mô với badge số site và thao tác sắc nét; nút Sửa (`ButtonLink` sm) và Xóa (`Button` sm danger) chuẩn hóa tokens.
  - **Hộp thoại xác nhận xóa kịch bản ([`delete-scenario-dialog.tsx`](file:///C:/Test/cns-simulator/src/components/admin/delete-scenario-dialog.tsx)):**
    - Card dialog bo 12px `rounded-[12px] border border-white/[0.12] bg-[#141f2a] shadow-2xl` với backdrop blur.
    - Icon cảnh báo badge `bg-red-500/10 text-red-400 border border-red-500/20`, các nút hành động chuẩn `Button`: "Giữ lại" (secondary) và "Xóa kịch bản" (danger).
  - **Wizard Tạo/Sửa Kịch bản ADS-B ([`scenario-wizard.tsx`](file:///C:/Test/cns-simulator/src/components/admin/scenario-wizard.tsx), [`scenario-wizard-form.tsx`](file:///C:/Test/cns-simulator/src/components/admin/scenario-wizard-form.tsx)):**
    - Container `max-w-[1280px]` căn giữa với breadcrumb `ArrowLeft` quay lại danh sách kịch bản.
    - Card các bước thiết lập cấu hình site/sensor bo góc 12px viền mờ `bg-[#141f2a]`.
    - Thanh điều hướng các bước (steppers) với active pill viền xanh `#0284c7`, footer tích hợp nút chuẩn `ButtonLink` ("Hủy"), `Button` secondary ("Quay lại") và `Button` primary ("Tiếp tục" / "Tạo kịch bản" / "Lưu thay đổi").
- **Kiểm tra chất lượng & Regression Guard:**
  - `npm run lint`: đạt (0 lỗi).
  - `npm run typecheck`: đạt (0 lỗi).
  - Vitest: các test suites của ADS-B, routing và catalog đều passed 100%.
  - `npm run build`: biên dịch sản xuất thành công 84 dynamic routes.
  - Giữ nguyên 100% dữ liệu Store, test assertions và luồng hoạt động.

### 2026-10-02 — Chuẩn hóa Design Tokens cho toàn bộ trang Ôn tập / Thực hành

- Áp dụng triệt để hệ thống Design Tokens (màu sắc HSL tối, font typography 3 tầng, border mờ tinh tế, border-radius 6/8/12px) từ trang Kịch bản tác giả sang toàn bộ 6 trang Ôn tập / Thực hành (`/review/[moduleId]`): DVOR 1150, DVOR 1150A, DME 1119A, DVOR 220, DME 320 và ADS-B.
- Tinh chỉnh `OperationsReviewDashboard` (`src/modules/training/operations-review-dashboard.tsx`):
  - Container chuẩn `max-w-[1280px]` căn giữa với breadcrumb điều hướng `Danh sách thiết bị` và icon `ArrowLeft`.
  - Header chuyên nghiệp với eyebrow `Ôn tập / Thực hành`, tiêu đề H1 sắc nét và mô tả rõ ràng.
  - Cụm điều khiển góc phải tích hợp `CountBadgePill` hiển thị số bài thi và nút `Button` primary "Thêm kịch bản" cho giám khảo.
  - Thay thế bảng dữ liệu sang giao diện tối tinh tế: STT badge bo 6px, tiêu đề kịch bản rõ ràng, tag mức độ `DifficultyBadge` tương phản cao, và nút `ButtonLink` "Bắt đầu" primary với icon `Play` (fill tam giác sắc nét, cân bằng quang học), chống ngắt dòng (`whitespace-nowrap`), mở rộng cột thao tác `w-32` hiển thị hoàn hảo trên 1 dòng đơn.
  - Chuẩn hóa modal dialog "Chọn kịch bản ôn tập" với card bo 12px viền mờ `border-white/[0.12] bg-[#141f2a] shadow-2xl`, thanh cuộn `cns-scrollbar`, danh sách checkbox bo 8px hover mượt mà và nút hành động chuẩn `Button`.
- Tinh chỉnh `ScenarioListFrame` (`src/components/ui/exam-workspace.tsx`) và `ScenarioDataTable` (`src/components/ui/scenario-data-table.tsx`): thanh tìm kiếm bo 8px, thead viền mờ 6% uppercase tracking 0.06em, các nút phân trang bo 8px (`size-8` 32px).
- Nâng cấp `ButtonLinkProps` trong `src/components/ui/button.tsx` hỗ trợ đầy đủ các thuộc tính của thẻ HTML anchor (`<a>`), đồng thời thêm thuộc tính `whitespace-nowrap shrink-0` vào `cnsButtonClass` bảo đảm mọi nút trong hệ thống không bị rớt dòng.
- **Kiểm tra chất lượng & Regression Guard:**
  - `npm run lint`: đạt (0 lỗi).
  - `npm run typecheck`: đạt (0 lỗi).
  - Toàn bộ test suite Vitest: **144 file / 881 test passed** (100% pass, 0 fail).
  - `npm run build`: biên dịch sản xuất thành công 84 dynamic routes.
  - Giữ nguyên 100% logic API `/api/review-scenarios`, cấu trúc URL tham số và quyền hạn người dùng.

### 2026-10-01 — Nhật ký chức năng và minh chứng khối/card trong bài nộp

- Theo phương án đã duyệt, trang giám khảo hiển thị `Tiêu chí đạt / Success criteria` trực tiếp và nhật ký theo tên chức năng/nút trên phần mềm; bổ sung thời gian, giá trị chọn, trạng thái trước → sau và lý do từ chối. Lệnh được chấp nhận dùng nền xanh nhẹ; kết quả đạt vẫn lấy từ evaluator của Scenario/bài nộp.
- Dùng token màu của theme sáng/tối, chữ trạng thái và icon cùng màu. Local hiển thị Bật/Tắt; boolean Alarm và Normal được diễn giải riêng để không đảo nghĩa cảnh báo. Bản nháp, yêu cầu bị từ chối và trạng thái tham khảo không được diễn giải thành cấu hình đã áp dụng hoặc kết quả đạt.
- JSON/tên trường nội bộ được thu gọn trong `Chi tiết kỹ thuật`; vẫn giữ dữ liệu gốc để đối chiếu. Presenter bài nộp giữ lại các `parameterChanges` hợp lệ của Apply/draft/restore/backup thay vì bỏ mất thay đổi tham số.
- Sau phản hồi của người dùng về khối/card, nối evidence đã lưu vào mục `Lựa chọn khối/card trong bài nộp`: tên khối/card, đúng vị trí TX/Monitor/card, lựa chọn thí sinh cạnh đáp án từ definition snapshot, lý do xử lý và danh sách đã kiểm tra. Không đọc lựa chọn từ store đang chạy hay tự lấy đáp án điền vào bài cũ.
- Bài cũ chưa lưu lựa chọn/xác nhận phần cứng hiển thị xám `Chưa có minh chứng`, không suy ra đạt từ summary cũ. Các bài SELEX có disposition `replace-module` ghi rõ tiêu chí vận hành là tham khảo theo contract evaluator hiện hữu; chúng không được cộng vào số tiêu chí bắt buộc đã đạt. Điểm chính thức tiếp tục do giám khảo nhập.
- Không sửa schema, migration, thuật toán mô phỏng hoặc dữ liệu production. Component nhật ký mới chỉ dùng trên trang review kỳ thi Scenario; nhật ký thí sinh/legacy giữ luồng hiện có.
- **Đã kiểm tra:** ESLint trực tiếp, TypeScript và **8 file / 75 test** đạt, gồm luồng UI chọn LVPS 1 → lưu → nộp → review đọc vị trí **1A3A4**/lý do từ submitted snapshot sau khi store thay đổi; PostgreSQL thật trong database cô lập kiểm tra round-trip selection/inspection/reasoning và kết quả kỹ thuật. Source test/mock auth/cache không thay thế browser QA production.
- **QA giao diện:** bản xem trước dùng component thực với dữ liệu minh họa; dark/light đạt tương phản chữ tối thiểu 7.17/5.89 ở bản khảo sát đầu, disclosure mở/đóng bằng Tab/Enter có focus-visible; 375px và landscape 812px không tràn ngang. Bổ sung khối/card đã render được và DOM xác nhận tên LVPS 1/vị trí 1A3A4/lý do/khớp đáp án; công cụ screenshot bị kẹt khi chụp bản cuối nên không lặp tiếp. Preview cục bộ: `http://127.0.0.1:3199/` (dữ liệu minh họa, không phải bài production).
- **Gate phát hành:** sau yêu cầu `commit push đi`, đã chạy đủ chuỗi CI Regression Guard bằng **Node 24.18.0** vì suite bài thi có thay đổi mock: `npm run lint` → `npm run typecheck` → toàn bộ **145 file / 906 test** (có PostgreSQL thật) → production build **84/84** đều đạt. CodeGraph sync và diff check đạt; scope Git gồm mã nguồn/test trực tiếp và README, không có env, database, log hoặc artifact xem trước.
- Người dùng đã cho phép commit/push `deploy/main`; CI và Dokploy được theo dõi sau push. Browser production đang đăng nhập chưa truy cập được do công cụ báo thiếu Codex auth token; chưa xác nhận bài thực tế trong ảnh có evidence phần cứng. Git push/CI đạt không thay thế xác nhận phiên bản đã deploy hoặc acceptance browser production.

### 2026-10-01 — Thống nhất Scenario Parameters cho ba thiết bị SELEX PMDT

- Triển khai kế hoạch 1.1 đã được duyệt cho DVOR 1150 không A, DVOR 1150A và DME 1119A: Trạng thái khởi đầu → Lỗi đưa vào → Điều kiện đạt → Chẩn đoán hai bước → Quyền chỉnh sửa; metadata ở đầu, preview/footer ở cuối.
- Tạo section, diagnosis presenter và policy controls dùng chung; giữ editor fault/criterion, schema và hardware occurrence riêng của từng model. Đổi nhãn kết luận thành `Kết luận PMDT mong đợi`, hiện checkpoint/lệnh và vai trò của tiêu chí vận hành theo disposition.
- Thêm optional `editPolicy` cho non-A schema v2; giữ whitelist legacy/preset và import v1→v2. Nối resolver vào ô cấu hình, Simulation Parameters, setter, Apply và protected-field comparison; không đổi thuật toán vật lý/chẩn đoán.
- Giữ danh sách Restricted khi chuyển qua Open và ưu tiên đúng explicit policy khi nó khác whitelist legacy. Kết quả phiên active của 1150A/DME được nối với evidence theo HUD hiện có; preview baseline được giải thích riêng.
- Hướng dẫn: [SELEX Scenario Parameters](docs/simulators/selex-scenario-parameters.md). Kế hoạch/checklist: [triển khai ba thiết bị](plans/refactor/2026-10-01-scenario-parameters-organization-unification-plan.md).
- Người dùng đã xem bản dev, chấp nhận giao diện tiếng Việt và yêu cầu commit/push. Gate Node 24: lint, typecheck, **16 file / 113 test trực tiếp liên quan**, production build **84/84** đạt. Test mới kiểm tra policy non-A v1/v2, guard security/Local/setter/Apply, explicit whitelist khác legacy, round-trip Open/Restricted trên cả ba panel và đánh giá đúng policy của snapshot kỳ thi.
- Không sửa navigation/AppShell/MOPIENS hoặc test setup nên không chạy lại toàn suite cục bộ. Toàn suite tiếp tục là gate của GitHub Actions. Dev log tham số login đã được tắt; `.env.local`, PostgreSQL local, log và script kiểm tra dưới `tmp/` không thuộc gói Git.
- Runtime sau bản này phải hiểu optional policy non-A trước khi dùng revision Open. Nếu đã lưu/giao bài Open, rollback UI phải giữ parser/resolver tương thích; không tự sửa snapshot/revision cũ để quay về runtime không hỗ trợ policy.
- Tại thời điểm chuẩn bị commit: diff/CodeGraph đạt; phát hành tới `deploy/main` đã được chấp thuận. CI/Dokploy và health bản mới được theo dõi sau push. Người dùng đã review dev; agent chưa có browser kết nối để QA trực quan production.

### 2026-10-01 — Khắc phục đăng nhập bản xem trước cục bộ

- Người dùng mở bản dev nhưng đăng nhập báo hệ thống xác thực đang bận. Xác định lỗi `DATABASE_URL is not configured`: `.env.local` còn cấu hình Supabase, chưa có kết nối PostgreSQL mà auth hiện tại sử dụng.
- Dùng PostgreSQL 17.11 có sẵn, tạo database local `cns_selex_preview` chỉ nghe `127.0.0.1:5433`; áp dụng 13 migration hiện có và cấu hình `.env.local` (file được ignore). Tài khoản admin local dùng hash scrypt; không ghi credential vào source/tài liệu.
- Tắt `logging.serverFunctions` trong Next config để tham số đăng nhập không xuất hiện trong log dev, xử lý log cục bộ trước đó và khởi động lại dev.
- Xác minh `/api/health` trả database OK; gọi login action thật bằng fixture local tạm thời nhận SUCCESS/session cookie, ba trang simulator trả 200 và có toolbar authoring với phiên xác thực. Fixture đã được dọn. Đây là bằng chứng HTTP/auth/SSR; người dùng sau đó đã review dev và duyệt giao diện.

### 2026-10-01 — Đưa phần nhận định sự cố lên trước simulator
- Theo yêu cầu thí sinh xác định sự cố trước khi thao tác phần mềm, đưa ba ô `Vị trí / sự cố nghi ngờ`, `Căn cứ chẩn đoán`, `Hướng khắc phục` lên trên simulator, giữ thứ tự trái sang phải này.
- Chỉnh vị trí JSX và khoảng cách của phần kết luận. Kiểm tra: ESLint targeted và `git diff --check` đạt; bố cục là thay đổi UI tĩnh theo workflow dự án.

### 2026-10-01 — Kết luận thí sinh, phần cứng và trạng thái SOLVED
- Xác nhận thiếu kết nối: HUD và stagebar DVOR 1150A/DME 1119A chỉ render trong mode preview, còn route item dùng mode student. Ba ô kết luận chưa được đưa vào route item nên payload answer vẫn trống.
- Thêm `Vị trí / sự cố nghi ngờ`, `Căn cứ chẩn đoán`, `Hướng khắc phục` dưới simulator. Cache theo session/item, đưa answer vào result khi lưu/nộp và đồng bộ với store Selex để không lẫn môn/phiên.
- Hiện HUD và nút `Tiếp tục: Xác định phần cứng` trong phiên thi; giữ chốt PMDT checkpoint trước bước hardware. Bước hardware hiển thị danh sách khối/card đã kiểm tra, đã chọn và ô `Lý do xử lý phần cứng`; dùng selector occurrence/card sẵn có. Nối lại bước hardware DVOR 1150 non-A trong route item. ADS-B lưu lựa chọn/inspection/reasoning từ workspace chẩn đoán hardware của Scenario.
- Giữ simulator căn giữa; toolbar của phiên thi có style theo theme, nút gọn, focus-visible và disabled state. HUD/student header dùng chữ `SOLVED` xanh lá; trạng thái `submitted` tiếp tục chỉ phản ánh việc đã nộp.
- Thêm evaluator adapter cho sáu module, đọc definition snapshot và checkpoint/evidence đã lưu. Không tin cờ `solved` hoặc summary từ client; Selex dựng lại snapshot/derived data, MOPIENS dùng evaluator thiết bị, ADS-B đối chiếu actions/QCMS/authentication/hardware.
- Server lưu summary kỹ thuật trong `result_summary_json`; trang giám khảo tính lại từ snapshot/result, kể cả bài cũ có đủ checkpoint, và hiện nhanh `SOLVED` / `IN PROGRESS` / `CHƯA ĐỦ DỮ LIỆU` đầu từng môn. Có danh sách tiêu chí để xem chi tiết; điểm chính thức vẫn do giám khảo nhập.
- Không thêm migration và không sửa dữ liệu các bài đã nộp. Kết luận/khối-card bị thiếu ở phiên bản trước vẫn để trống nếu không từng được ghi nhận; không tạo câu trả lời hoặc evidence thay thí sinh.
- Gate Node 24 đạt lint → typecheck → **140 file / 875 test** (gồm **24 ca PostgreSQL thật**) → production build; đã build lại sau chỉnh CSS toolbar. Test route item kiểm tra nhập cả ba trường, sang hardware, chọn đúng LVPS 1A3A4, lưu inspection/selection/reasoning và hiển thị SOLVED; test evaluator giữ strict PMDT→hardware, chặn cờ SOLVED giả, protected field và thiếu checkpoint.
- **Giới hạn xác minh:** Workflow UI kiểm chứng bằng Vitest, auth/Next cookie/cache integration được mock; PostgreSQL/schema/transaction là thật trên database cô lập. Chưa QA trực quan production do Computer Use thiếu Codex auth token. Khôi phục checkpoint server đầy đủ, finalize timeout tự động và pilot vẫn còn trong kế hoạch.

### 2026-10-01 — P5: mở bài nộp và chấm điểm giám khảo
- Bỏ nền xanh nhạt toàn dòng `submitted`/`timed_out` ở bảng mã để giữ tương phản của theme tối. Chỉ chữ `submitted` dùng màu xanh lá từ token của theme.
- Tên thí sinh, mã hint và link `Xem bài / Chấm điểm` mở `/admin/scenario-exams/[examId]/results/[codeId]`. Cùng một người có nhiều mã vẫn mở đúng bài theo code ID, không theo tên hoặc tài khoản dùng chung.
- Trang review hiển thị từng môn, Scenario/revision đã cấp, thời gian, câu trả lời, nhật ký kỹ thuật, cấu hình/checkpoint, QCMS/Terminal hoặc chẩn đoán/phần cứng theo payload đã lưu. Dữ liệu cấu trúc được mở theo từng mục; đối chiếu tham chiếu bằng definition snapshot, không tải lại thư viện/source hiện tại.
- Giám khảo nhập điểm 0–100 (tối đa hai chữ số thập phân) và nhận xét tối đa 4000 ký tự cho từng item. Hiển thị điểm đã lưu, người chấm và thời gian chấm; số 0 được giữ đúng, không coi là chưa nhập điểm.
- Query/action kiểm tra quyền admin như workspace giám khảo hiện hành; chặn student/teacher, kiểm tra exam/code/item thuộc cùng phiên và chỉ chấm item `submitted`/`timed_out` có result hợp lệ. Không thay đổi result/definition/status nộp khi lưu điểm.
- Lưu score/comment/reviewed_by/reviewed_at cùng audit `review_updated` trong transaction; rollback điểm và thông tin người chấm nếu audit thất bại. Không thêm migration, không gọi action/query kỳ thi legacy; chỉ tái sử dụng pure presenter nhật ký PMDT.
- Gate Node 24 đạt: lint → typecheck → **139 file / 865 test** (gồm **23 ca PostgreSQL thật**) → production build; CodeGraph sync/diff check đạt. Regression kiểm tra chữ xanh không tô nền, link đúng code, score 0/85.25/100, dữ liệu snapshot, cách ly exam/code, chặn chấm trước nộp, không sửa evidence và rollback audit.
- **Giới hạn:** QA trực quan production chưa chạy do Computer Use báo thiếu Codex auth token. Trang đọc bài và nhập điểm đã viết/kiểm thử; acceptance browser toàn bộ sáu module, summary evaluator tự động, khôi phục checkpoint server và finalize timeout vẫn còn trong kế hoạch.

### 2026-10-01 — Căn giữa simulator và nộp bài kết thúc phiên thi
- Căn giữa PMDT trong wrapper của trang làm bài, ghi đè quy tắc căn trái ở breakpoint của skin cũ. Khung nhỏ hơn simulator vẫn cuộn ngang và giữ mép trái truy cập được.
- Thêm `Lưu bài làm` và `Nộp môn` cạnh countdown; định kỳ lưu bản nháp lên server mỗi 10 giây và lưu khi bấm `Quay lại phiên thi`. Nếu runtime chưa nạp hoặc khởi tạo lỗi, vẫn có thể quay lại phiên.
- Thêm `Nộp bài và kết thúc phiên thi` ngay dưới danh sách các môn. Có xác nhận trước khi nộp; nút bật khi tất cả môn đã bắt đầu và phiên còn hạn. Server yêu cầu mỗi môn có kết quả hợp lệ trước khi hoàn tất, không đánh dấu hoàn thành chỉ vì đã mở simulator.
- Kết quả lấy trực tiếp từ sáu runtime, bao gồm cấu hình/nhật ký/chẩn đoán/phần cứng hoặc QCMS/terminal tùy thiết bị; định danh bằng session item/module/scenario/revision. Loại account credential và definition lặp khỏi payload, giới hạn JSON 750 KB và độ sâu. Điểm giám khảo không lấy từ candidate payload.
- Trang phiên thu hồi bài Selex đã lưu cục bộ từ phiên bản trước; chọn bản mới hơn giữa cache theo thao tác và bản autosave định kỳ. Lưu thành công rồi mới nộp toàn phiên; nếu mất kết nối hoặc lưu thất bại, giữ phiên mở để thử lại.
- Nộp môn và nộp toàn phiên kiểm tra role/cookie, khóa session/code/subject/item, dùng lại kết quả đã nộp khi retry và chặn sửa kết quả sau nộp. Nộp toàn phiên cập nhật item, môn, session và code cùng audit trong một transaction; rollback toàn bộ nếu audit hoặc bất kỳ bước nào thất bại.
- Dùng `result_json`, status, timestamp và audit event đã có; không thêm migration, không đổi deadline hoặc mã thí sinh production. Sau nộp, trang phiên hiện `Đã nộp bài`, ẩn thao tác tiếp tục và nút nộp.
- Gate cuối đạt trên Node 24: lint → typecheck → **137 file / 834 test** (gồm **20 ca PostgreSQL thật**) → production build; CodeGraph sync/diff check đạt. Các ca mới kiểm chứng nộp hai môn, double submit đồng thời, không ghi đè bài đã nộp, cách ly mã, deadline, payload sai/credential, thiếu bài và rollback audit; regression UI chờ React hoàn tất transition trước khi thao tác lại.
- **Giới hạn:** chưa QA trực quan production vì Computer Use không có browser khả dụng. Đã lưu checkpoint lên server nhưng khôi phục đầy đủ checkpoint server cho mọi module, finalize tự động khi hết giờ và màn hình giám khảo đọc/chấm bài vẫn là phần tiếp theo của P4/P5.

### 2026-10-01 — P4: mở và tiếp tục môn từ Scenario đã cấp
- Xác nhận nguyên nhân: `Bắt đầu môn` đã lưu item/snapshot nhưng handler chỉ cập nhật danh sách, chưa chuyển trang; môn đang làm chỉ hiện `Scenario đã được cố định`.
- Sau khi bắt đầu thành công, chuyển thẳng đến `/student/scenario-exams/session/items/[itemId]`. Môn `in_progress` có nút `Tiếp tục môn` dùng item đã lưu; môn đã kết thúc hoặc phiên hết hạn không có thao tác tiếp tục.
- Route làm bài kiểm tra role Thí sinh, cookie phiên, quan hệ item/môn/mã, trạng thái và deadline bằng PostgreSQL. Runtime đọc `definition_snapshot_json`, không đọc lại Scenario nguồn hoặc pool Kiểm tra; sửa/gỡ nguồn sau khi cấp không đổi đề đang làm.
- Nối snapshot vào cả sáu runtime: DVOR 1150, DVOR 1150A, DME 1119A, DVOR 220, DME 320 và ADS-B. PMDT dùng cơ chế khởi tạo học viên hiện có; MOPIENS không hydrate cấu hình cá nhân hoặc hiện công cụ authoring trong phiên thi; ADS-B dùng QCMS/terminal của snapshot và cache terminal theo item/revision.
- DVOR 1150A/DME 1119A khởi tạo sạch khi đổi item để đáp án và nhật ký cũ không đi vào phiên mới. Định danh lưu cục bộ gồm session/item/revision; giữ deadline gốc khi mở lại. Countdown chặn thao tác khi hết giờ; đây chưa phải finalize timeout trên server.
- Bổ sung regression UI cho bắt đầu → chuyển trang, resume từ dữ liệu đã lưu, lỗi cấp/lỗi mạng, trạng thái terminal, loader Strict Mode, URL không thay snapshot, runtime của sáu module và cách ly trạng thái PMDT. Integration PostgreSQL kiểm chứng cách ly hai mã cùng tài khoản, snapshot bất biến và chặn bài hết hạn/đã kết thúc.
- Gate cuối đạt trên Node 24: `lint` → `typecheck` → **136 file / 802 test** (có **12 ca PostgreSQL thật**, không skip suite này) → production build; CodeGraph sync và diff check đạt. Auth và Next cookie/cache trong suite integration được mock; schema, transaction và SQL chạy thật trên database cô lập.
- Thêm `tmp/**` vào ESLint ignores cho artifact/helper cục bộ, giữ kiểm tra mã nguồn và test. Một lượt gate bị công cụ dừng ở giới hạn 240 giây và đóng stdout (`EPIPE`); lượt tiếp theo lưu log trên đĩa và hoàn tất với exit code 0. Cụm PostgreSQL test tạm đã dừng sau kiểm tra.
- **Giới hạn xác minh:** QA trên trình duyệt chưa chạy do Computer Use báo `Codex auth token is unavailable`; chưa xác minh UI production. Không thêm migration trong đợt này. P4 còn checkpoint trên server, submission/idempotency, finalize timeout; P5 còn review/điểm giám khảo. Mở lại giữ Scenario và deadline; không coi đó là đã hoàn tất khôi phục tiến độ server cho mọi module.

### 2026-09-30 — Điều tra lỗi cấu hình bảo mật mã kỳ thi sau tự triển khai

- Lỗi “Thiếu cấu hình bảo mật mã kỳ thi” khi tạo mã xuất phát từ runner web không còn `SCENARIO_EXAM_CODE_ENCRYPTION_KEY`: khóa trước đó chỉ được gắn vào Docker service và bị Dokploy thay thế ở lần deploy tiếp theo.
- Kiểm tra production: bảng `scenario_exam_codes` có 3 mã cũ và 0 mã có `code_ciphertext`; có thể tạo khóa mới mà không mất khả năng giải mã mã mới đã phát hành. Docker service nhận khóa hợp lệ khi gắn tạm, nhưng lần tự deploy sau đó lại bỏ biến này; health vẫn trả 200 vì không kiểm tra cấu hình cấp mã.
- Dokploy lưu nguyên khối environment ở dạng mã hóa. Việc thêm dòng trực tiếp vào database không được Dokploy áp dụng; đã gỡ dòng thử nghiệm và khôi phục nguyên trạng dữ liệu environment. Runner sau tự deploy hiện **chưa có khóa**. Cần tạo khóa 32 byte dạng hex mới, thêm `SCENARIO_EXAM_CODE_ENCRYPTION_KEY` qua màn hình Environment của ứng dụng `cns-simulator-web` trong Dokploy, lưu và redeploy; sau đó kiểm tra runner và luồng tạo mã/PDF bằng phiên Giám khảo.

### 2026-09-30 — Hiển thị đúng kỳ thi sắp mở ở tab Thí sinh

- Tách trạng thái vòng đời (`draft/open/locked/...`) khỏi khả năng vào thi theo lịch: `upcoming`, `available`, `ended` và các trạng thái khóa/đóng được tính bằng giờ PostgreSQL.
- Tab `/student/scenario-exams` hiển thị kỳ thi đã mở nhưng chưa tới `opens_at`, khóa nút nhập mã cho tới giờ bắt đầu; lịch mở/đóng hiển thị cố định theo giờ Việt Nam (UTC+7).
- Bổ sung nút làm mới danh sách, nhãn trạng thái rõ ràng và thông báo hướng dẫn khi danh sách trống. Điều kiện redeem server-side vẫn yêu cầu đúng cửa sổ thời gian, không thay đổi mã hoặc dữ liệu production.
- Kiểm tra đạt: 65 test action/query, 10 test integration PostgreSQL 17.11 cô lập, typecheck, ESLint targeted và `git diff --check`; production browser QA sau deploy còn chờ xác minh.

### 2026-09-30 — Xuất PDF danh sách mã vào thi

- Bổ sung migration `0013_scenario_code_export_encryption.sql`: giữ `code_hash` cho redeem một lần và lưu thêm envelope AES-256-GCM cho mã phát hành mới; khóa runtime là `SCENARIO_EXAM_CODE_ENCRYPTION_KEY` (32 byte dạng hex), không lưu plaintext/log/DTO thường.
- Thêm endpoint admin-only `/api/scenario-exams/[examId]/codes.pdf` với `no-store`, audit `code_exported`, PDF A4 ngang có thông tin kỳ thi, lịch UTC+7, STT, họ tên, đơn vị, mã, môn, tiến độ, trạng thái và phân trang lặp header.
- Font Geist Regular/Bold và license được bundle trong `public/fonts`; PDF QA tiếng Việt 4 trang đã render và kiểm tra trực quan bằng PyMuPDF. Các mã cũ chỉ có hash/hint sẽ được ghi rõ là không khôi phục được, không tự cấp lại.
- Đã kiểm tra: encryption round-trip/tamper, route authorization/audit, migration guard, PDF generator, PostgreSQL integration, typecheck và production build. Migration `0013` đã áp dụng trên đúng database `cns_simulator` với checksum khớp; secret 32-byte đã gắn vào service, runner mới có route/font và health production 200. Gọi route chưa xác thực trả 401; browser download với tài khoản Giám khảo còn chờ xác minh.

### 2026-09-30 — Hotfix SQL và kiểm thử thực tế kỳ thi Scenario bằng mã

- Sửa lỗi tạo kỳ thi `could not determine data type of parameter $3`: khai báo kiểu text cho tham số audit JSON; sửa cùng lỗi ở audit cấp scenario (`$4`/`$5`).
- Sửa cú pháp `FILTER`/ép kiểu ở thống kê hoàn tất môn, giúp mở trang chi tiết ngay cả khi kỳ thi chưa có mã.
- Bắt đầu môn khóa session/subject trước rồi đọc lại item bằng statement riêng: request đồng thời dùng lại snapshot đã commit; không khóa nullable side của `LEFT JOIN`, không random lại. Kiểm tra deadline/trạng thái trước khi trả item.
- Revalidate đúng route mới; kiểm tra UUID/định dạng code trước SQL. Thông báo nghiệp vụ vẫn cụ thể; lỗi nội bộ được trả bằng tiếng Việt an toàn, log chỉ giữ operation/SQLSTATE, không in SQL, PII hoặc token. Không hướng dẫn nhập lại code đã tiêu thụ khi mất cookie.
- Bổ sung test action/query và integration PostgreSQL thật, kiểm tra create → open → issue → redeem → start, rollback audit, double redeem/start, pool đúng môn, cách ly theo token/code và snapshot cố định. Database test mới mỗi lượt, chỉ dùng fixture, tự xóa sau khi chạy; auth và Next cookie/cache được mock.
- CI có service PostgreSQL 17 riêng để các kiểm thử SQL được chạy bắt buộc trong `npm run test:run`. Local mặc định bỏ qua suite PostgreSQL nếu chưa cấu hình biến riêng; không coi lượt bỏ qua là đã kiểm chứng SQL.
- Kiểm tra đạt trên Node 24: lint toàn repo, typecheck, **130 file/756 test**, production build, CodeGraph sync và `git diff --check`. Trong đó có **58 test action/query mới + 9 test PostgreSQL 17.11 thật**; suite database đã chạy, không skip.
- Chạy local bằng endpoint PostgreSQL **cô lập** (user cần quyền tạo database):

  ```powershell
  $env:SCENARIO_EXAM_TEST_DATABASE_URL = 'postgresql://<test-user>:<test-password>@127.0.0.1:55432/cns_scenario_exams_test'
  npx vitest run tests/integration/scenario-exams.postgres.test.ts tests/scenario-exams/
  ```

  Suite chỉ chấp nhận host loopback và database kiểm tra tên `cns_scenario_exams_test`; không fallback sang `DATABASE_URL` hoặc `.env.local`. Mỗi lượt tự tạo database `cns_exam_test_<uuid>`, chạy migration thật và chỉ xóa đúng database do lượt đó tạo.
- Không thêm/sửa migration và không xóa hoặc thay đổi dữ liệu production. Hotfix không bao gồm runtime/nộp bài/finalize timeout/review P4/P5 đang còn dở; browser QA production vẫn phải xác minh riêng.

### 2026-09-30 — Căn chỉnh nhịp các ô nhập kỳ thi Scenario
- Căn các field form tạo kỳ thi theo cùng nhịp label → input → hint; thêm `items-start` và hint đối xứng cho các cột thời gian/tên kỳ thi.
- Kiểm tra đạt: ESLint component, typecheck và `git diff --check`.

### 2026-09-30 — Sửa lỗi truy cập tab Thí sinh khi đăng nhập tài khoản admin
- Route `/student/scenario-exams` không còn ném server error khi người dùng đang đăng nhập role admin/khác student.
- Hiển thị màn hình hướng dẫn rõ ràng yêu cầu đăng nhập tài khoản Thí sinh; session/code flow không bị thay đổi.
- Kiểm tra đạt: ESLint targeted, typecheck, `git diff --check` và production build.

### 2026-09-30 — P4 foundation: candidate code session
- Thêm entry/session cho role Thí sinh tại `/student/scenario-exams`: chọn kỳ thi, redeem mã một lần, cookie session HttpOnly riêng và hiển thị đúng module được cấp.
- `startScenarioExamSubjectAction` chọn ngẫu nhiên một membership Kiểm tra tại thời điểm bắt đầu môn, snapshot definition/revision và không random lại khi retry.
- Thêm query/session types và timer UI; submit/evidence runtime tiếp tục ở phase kế tiếp.
- Kiểm tra đạt: ESLint targeted, typecheck và focused scenario-exam tests.

### 2026-09-30 — P3: Tab Giám khảo kỳ thi bằng mã code
- Thêm route mới `/admin/scenario-exams`, tách khỏi luồng `src/lib/exams` legacy: danh sách kỳ thi, tìm kiếm, tạo kỳ thi, mở/khóa/đóng kỳ thi.
- Thêm form phát mã theo tên, đơn vị và các module được tích; hiển thị pool scenario Kiểm tra trước khi cấp mã, lưu plaintext code chỉ một lần ở giao diện.
- Thêm bảng tiến độ theo mã và module đã cấp; code/session data lấy từ domain `scenario_exam_*` mới.
- Giữ `/admin/exams` legacy để compatibility, chưa xóa hoặc chuyển dữ liệu cũ.
- Kiểm tra đạt: typecheck, ESLint targeted, production build và CodeGraph sync.

### 2026-09-30 — Sửa lỗi lưu thư viện ADS-B trên production
- Tách hẳn câu SQL chọn source theo nhánh admin/teacher trong `PUT /api/scenario-libraries`, bảo đảm số placeholder và params luôn khớp; không còn phụ thuộc predicate động cho admin.
- Thêm regression test mô phỏng lỗi bind parameter khiến giao diện báo `Không thể cập nhật thư viện kịch bản.`.
- Bổ sung migration `0012_adsb_review_assignment_support.sql` để cột Ôn tập có thể lưu assignment ADS-B; migration không xóa hay thay đổi các row hiện có.
- Kiểm tra đạt: focused API tests 7/7, ESLint, typecheck và production build.

### 2026-09-30 — Chuẩn hóa ADS-B và nền tảng kỳ thi bằng mã code (P1/P2)
- Thêm adapter Scenario Parameters ADS-B, chấp nhận dữ liệu legacy `title/easy|medium|hard` và chuẩn hóa thành `name/basic|intermediate|advanced`; giữ nguyên site/sensor, expected actions, QCMS/event log và hardware fault.
- Thêm ADS-B vào module registry/review catalog, chống card trùng trong `/authoring`, và bổ sung panel phân chia ADS-B vào hai thư viện Ôn tập/Kiểm tra trong giai đoạn chuyển tiếp.
- Tạo migration expand-only `0010_adsb_scenario_parameters_and_library.sql`: mở module constraint, tạo revision counters và backfill 17 scenario legacy vào `simulator_scenario_parameters`; không tự publish membership.
- Tạo migration `0011_scenario_code_exam_sessions.sql` cho kỳ thi code-based: kỳ thi, mã hash một lần, module được chọn, session, snapshot session item và audit event; chưa nối UI kỳ thi mới.
- Production đã chạy migration bằng runner có advisory lock/checksum: 0010/0011 apply thành công; ADS-B source = 17, ADS-B exam library = 0, bảng code/session = 0; health database 200, web/postgres healthy.
- Kiểm tra local đạt: focused tests, ESLint, typecheck, production build, `git diff --check` và CodeGraph sync. Database rehearsal local chưa chạy vì máy không có Docker/psql và Chocolatey/winget bị chặn bởi quyền Administrator.

### 2026-10-02 — Tinh chỉnh giao diện trang Kịch bản DVOR 1150A chuẩn Design Tokens
- Chuẩn hóa hệ thống Design Tokens trong `theme-tokens.css`: thang radius (6px tag/checkbox, 8px button/input/pill, 12px card), màu chữ phân tầng (#E6EDF5, #9AA9BC, #6B7A8D), viền mờ 6–8%, scrollbar mảnh bo tròn `cns-scrollbar`.
- Xây dựng component `Button` và `ButtonLink` dùng chung tại `src/components/ui/button.tsx`: chuẩn hóa 3 cấp độ (Primary nền xanh ATTECH, Secondary/Ghost viền mờ 12%, Danger ghost đỏ); 2 kích thước (32px cho hàng bảng, 36px cho hành động trang); bo góc 8px; đầy đủ hover, active, focus-visible ring 2px, disabled.
- Tinh chỉnh khối `Phân chia thư viện`: header cân xứng trái/phải; số lượng kịch bản chuyển thành chip pill (24px, radius 999px); checkbox 16px bo 4px căn giữa; scrollbar mảnh; sticky action bar ở đáy card với nút "Lưu thay đổi" (disabled mờ khi chưa có thay đổi, sáng lên khi có thay đổi).
- Tinh chỉnh trang quản lý kịch bản `DVOR 1150A`: container max 1280px căn giữa; header H1 (28-32px) + mô tả max-width 640px; cụm tiêu đề thiết bị cân xứng với chip trạng thái nhỏ (chấm xanh + chữ); bảng kịch bản hàng cao 56–64px; tên kịch bản 14px font-medium; slug kỹ thuật dùng font JetBrains Mono 12px màu mờ dịu mắt; badge độ khó phân màu; status "Đã lưu" chấm xanh 6px + chữ 12px; cột Thao tác căn phải thẳng hàng.
- Tinh chỉnh AppShell Navbar: chiều cao nav 60px; tab đang chọn ("Kịch bản") dùng pill bo 8px nền xanh mờ, chữ xanh sáng; các mục khác chữ phụ, hover sáng; mobile drawer khớp vị trí top 60px.
- Kiểm tra đạt: 11/11 file test layout (44/44 tests), `npm run lint` (0 errors, 0 warnings), `npm run typecheck`, và `npm run build` (84/84 static pages).

### 2026-09-30 — Giới hạn vùng chọn kịch bản trong thư viện
- Giới hạn bảng phân chia kịch bản vào thư viện Ôn tập/Kiểm tra ở vùng cao khoảng 5 dòng; danh sách dài có thể cuộn dọc và vẫn hỗ trợ cuộn ngang trên màn hình hẹp.
- Giữ hàng tiêu đề cùng checkbox “Chọn tất cả” cố định khi cuộn; thêm nhãn vùng và khả năng focus bằng bàn phím cho vùng danh sách.
- Kiểm tra đạt: focused test `tests/layout/scenario-library-controls.test.tsx`, ESLint hai file bị ảnh hưởng, typecheck, `git diff --check` và CodeGraph sync.

### 2026-09-22 — Nâng cấp 8 và bổ sung 10 scenario DME 1119A hai bước
- Nâng cấp 8 preset DME 1119A hiện có với diagnosis contract: PMDT checkpoints, Full/On-Air diagnostic mode, manual references, disposition thay LRU hoặc chỉnh phần mềm.
- Bổ sung 10 scenario LRU mới theo manual 1119A-0001M: Monitor Interrogator 1, RTC 1, LPA 1, TX1 Power Supply, RMS Processor, Facilities CCA, BCPS 1, Interface CCA, RF Switch và LCU.
- Nối Fault Isolation result với trạng thái scenario và mở Bước 2 cho review/student mode; hardware occurrence dùng trực tiếp catalog diagram-to-cabinet DME 1119A.
- Tạo đủ 18 JSON fixture tại `output/dme1119a-scenarios-20260922/`: 8 scenario cũ đã enrich + 10 scenario mới.
- Bổ sung test xác nhận hardware occurrence chính xác và xác nhận riêng trường hợp software-only không được chọn phần cứng.
- Kiểm tra đạt: typecheck, lint, 45 test DME/fixture ban đầu và 28 test focused cho scenario/evidence/mapping.

### 2026-09-22 — Mở các màn hình PMDT cần cho Fault Isolation
- Browser QA production phát hiện các menu `Diagnostics > Power Up Results`, `Diagnostics > Fault Isolation`, `Monitor 1/2 > Test Results` và `Monitor 1/2 > Fault History` vẫn bị đánh dấu `disabled`, khiến quy trình troubleshooting không thể bắt đầu.
- Bật các menu này và thêm regression assertions vào `tests/state/vor-pmdt-store.test.ts`.
- Kiểm tra lại đạt: lint, typecheck, build và 27/27 focused tests.

### 2026-09-22 — Bổ sung 10 scenario DVOR 1150A và quy trình chẩn đoán hai bước
- Bổ sung 10 scenario troubleshooting mới theo manual 571150A-0002E: Audio Generator TX1, Synthesizer TX2, Monitor 1, LVPS TX1, BCPS TX2, RF Monitor, Carrier Amplifier TX2, Sideband Amplifier TX1, Commutator Controller và Monitor 1 calibration.
- Mở rộng Scenario Parameters bằng hợp đồng `diagnosis`: PMDT checkpoints, loại chạy Diagnostics, kết luận thay module hay chỉnh phần mềm, manual references và hardware occurrence ID.
- Nối Fault Isolation/Power-Up Diagnostics với trạng thái scenario; Full Diagnostics yêu cầu Local/Security phù hợp và hiển thị cảnh báo NOTAM.
- Bổ sung Bước 2 dùng trực tiếp catalog sơ đồ DVOR 1150A: occurrence trên schematic được ánh xạ tới đúng cabinet hotspot, phân biệt TX1/TX2 và cho phép xác nhận trường hợp không thay phần cứng.
- Tạo 10 JSON fixture để import tại `output/dvor1150a-scenarios-20260922/`.
- Kiểm tra đạt: `npm run lint`, `npm run typecheck`, `npx vitest run tests/state/vor-pmdt-store.test.ts tests/vor/pmdt-shell.test.tsx tests/vor/monitor-screens.test.tsx tests/qa-generate-dvor1150a-scenarios.test.ts` (27/27 tests), `npm run build`, `git diff --check` và CodeGraph sync.

### 2026-09-17 — Chuẩn hóa button Kịch bản và Ôn tập
- Chuẩn hóa các button chữ trong catalog, bảng, modal Ôn tập và luồng tạo/sửa ADS-B về góc `4px` (`rounded`), `text-xs`, padding gọn; giữ nguyên màu primary/danger, loading/disabled và focus-visible.
- Chuẩn hóa các icon action, pagination và close modal về góc `4px`, nhưng giữ vùng bấm `size-9`/`size-11` để không làm giảm khả năng thao tác.
- Đã kiểm tra trực quan preview local cho catalog Kịch bản ADS-B và modal Ôn tập DVOR 220 trước khi phát hành.
- Kiểm tra: 8/8 file test UI liên quan, 23/23 test và focused ESLint đạt.

### 2026-09-17 — Chuẩn hóa ADS-B vào namespace Kịch bản
- Khôi phục card ADS-B tại `/authoring` nhưng giữ riêng mô hình kịch bản legacy `scenarios`/`/api/scenarios`, không ép vào schema Scenario Parameters JSON của năm thiết bị PMDT/MOPIENS.
- Chuẩn hóa danh sách, tạo và sửa ADS-B tại `/authoring/ads-b`, `/authoring/ads-b/create` và `/authoring/ads-b/edit`; các route `/admin/ads-b`, `/admin/create` và `/admin/edit` chuyển hướng tương thích về URL mới.
- Cập nhật liên kết nội bộ dashboard, wizard và empty state để không quay lại namespace `/admin/*`.

### 2026-09-17 — Bổ sung quy tắc chống tái phát lỗi GitHub Actions CI
- Ghi `GitHub Actions CI Regression Guard` vào `AGENTS.md`: yêu cầu kiểm tra full pipeline Node 24 khi đụng App Router/MOPIENS UI/test setup; nêu mock `useRouter` + `useSearchParams`, kỳ vọng nút quay lại nội tuyến và ranh giới giữa warning `act(...)` với lỗi test.

### 2026-09-17 — Khôi phục GitHub Actions CI cho MOPIENS và AppShell
- Sửa test harness cho UI workflow DVOR 220 và DME 320: mock `next/navigation` cung cấp App Router và search params rỗng khi render component độc lập trong Vitest.
- Đồng bộ test dispatcher MOPIENS với cùng router mock.
- Cập nhật kỳ vọng AppShell theo hành vi hiện hành: DVOR 220/DME 320 đã có nút quay lại nội tuyến để tránh render trùng; thanh chung chỉ hiện cho simulator không có thanh riêng và điều hướng về trang chủ.
- Xác nhận pipeline tương đương GitHub Actions với Node 24: `lint`, `typecheck`, 109/109 test files (620/620 tests) và build 75/75 routes đều đạt.

### 2026-09-16 — Tách danh sách thiết bị và kho Kịch bản
- Đổi `/authoring` thành catalog gồm đúng năm thiết bị có Scenario Parameters: DVOR 1150, DVOR 1150A, DME 1119A, DVOR 220 và DME 320; card tái sử dụng bố cục, trạng thái và điều hướng của tab `Ôn tập`.
- Mỗi card mở `/authoring/[moduleId]`, hiển thị bảng kịch bản, import JSON, sửa nhanh, tải JSON, mở simulator và xóa chỉ cho thiết bị đã chọn; thêm điều hướng quay về danh sách thiết bị.
- Chuyển route authoring của ba PMDT Selex về namespace `/authoring/*`; không thay đổi API, schema, dữ liệu kịch bản hoặc dữ liệu Ôn tập.

### 2026-10-02 — Chuẩn hóa Design Tokens và bố cục UI trang Quản lý Kịch bản
- Chuẩn hóa hệ thống Design Tokens và bố cục UI cho trang Quản lý Kịch bản tác giả (`/authoring/[moduleId]`).
- Bổ sung token `--cns-radius-full: 999px;` và thiết lập `[scrollbar-gutter:stable]` vào hệ thống token CSS.
- Card "Phân chia thư viện": Sử dụng CSS Grid đồng bộ `[minmax(0,1fr)_150px_150px]`, tâm của checkbox "Chọn tất cả" và các checkbox từng hàng bên dưới thẳng hàng tuyệt đối 100%; lề phải 24px (`px-6`) cân xứng với lề trái 24px; scrollbar stable chống rung giật layout.
- Đầu trang & Header thiết bị: Điều chỉnh khoảng cách chuẩn Windows 11; tên thiết bị 18px leading-none thẳng hàng baseline với chip trạng thái; bổ sung bản đồ mô tả chuyên môn loại bỏ hiện tượng lặp lại tên thiết bị khi `name === shortName`; nút "Thêm kịch bản" căn giữa dọc với khối thông tin.
- Bảng kịch bản: Chống vỡ dòng tên kịch bản dài bằng `truncate` và tooltip `title`; chuyển đổi các nút phụ ("Sửa nhanh", "Tải JSON", "Xóa") sang nút icon-only 32x32px với `aria-label` và `title` tooltip đầy đủ; giữ nguyên nút "Mở simulator" (icon + text, font-medium).
- Kiểm tra tự động CI Regression Guard: `npm run lint` (0 lỗi), `npm run typecheck` (0 lỗi), `npm run test:run` (144 test files, 881 tests passed, 0 failures), `npm run build` (84 routes biên dịch thành công).
- Xác minh trực quan bằng ảnh chụp 1440px và 1280px: tâm checkbox thẳng hàng tuyệt đối, tên kịch bản gọn gàng trên một hàng, lề phải card đúng 24px.

### 2026-09-16 — Phân bổ Scenario Parameters vào Ôn tập
- Thêm migration `0006_simulator_review_scenario_assignments.sql`: lưu tập con kịch bản được publish theo thiết bị, thứ tự hiển thị, người gắn và thời điểm gắn; khóa ngoại ghép chặn phân bổ chéo thiết bị và tự dọn phân bổ khi kịch bản gốc bị xóa.
- Thêm API `/api/review-scenarios`: người đã đăng nhập được đọc danh sách đã publish; chỉ admin được thay thế danh sách của một thiết bị trong transaction. API kho kịch bản chỉ cho học viên đọc chi tiết khi kịch bản đó đã được publish.
- Mở giao diện Ôn tập thống nhất cho DVOR 1150, DVOR 1150A, DME 1119A, DVOR 220 và DME 320. Giám khảo dùng modal checkbox `Thêm kịch bản`; học viên chỉ thấy các hàng đã gắn.
- Nút bắt đầu mở simulator đúng thiết bị với `scenarioId` và cờ `review=1`; Scenario Parameters được nạp và Apply tự động, không mở editor dành cho giám khảo.
- Migration `0006` đã áp dụng trực tiếp trên PostgreSQL production bằng một transaction và được đăng ký checksum; không restart hay tái tạo service.
- Sửa lỗi runtime khi chọn checkbox trong modal: chụp trạng thái `checked` trước callback state để không tham chiếu `event.currentTarget` đã bị React giải phóng; bổ sung test tương tác chống tái phát.
- Tách action bắt đầu Ôn tập khỏi quyền biên soạn Scenario: kịch bản đã được API xác nhận publish có thể khởi tạo chế độ `student` mà không yêu cầu tài khoản PMDT cấp 3 hoặc bật editor giám khảo; schema và điều kiện trạng thái ban đầu vẫn được validate trước khi Apply.
- Kiểm tra cục bộ: 77/77 test liên quan và build 74/74 route đạt trước khi kiểm thử browser production.

### 2026-09-16 — Mở giao diện ôn tập DVOR 220 và DME 320
- Chuyển trạng thái hai module DVOR 220 và DME 320 trong tab `Ôn tập` từ `Chuẩn bị` sang `Sẵn sàng`.
- Đồng bộ trạng thái `Kịch bản` của DVOR 220 và DME 320 sang `Sẵn sàng`, để các thiết bị đã có Scenario Parameters mở đúng hành động `Quản lý kịch bản`.
- Thay trang giữ chỗ bằng bảng danh sách tình huống thống nhất với DVOR 1150, DVOR 1150A và DME 1119A, gồm các cột STT, Tiêu đề, Mức độ và Thao tác.
- Hiện chưa tạo dữ liệu tình huống: mỗi bảng hiển thị `0 bài` và thông báo chưa có tình huống nào được gắn vào ôn tập.
- Component đã nhận danh sách tình huống qua props để sẵn sàng nối dữ liệu phân bổ về sau, nhưng chưa xây API hoặc chức năng gắn kịch bản trong phiên này.
- Kiến trúc dự kiến: giám khảo tạo kho kịch bản, chọn một tập con để gắn vào ôn tập theo từng thiết bị; thí sinh chỉ nhìn thấy và thực hành các kịch bản đã được gắn. Các kịch bản chưa gắn có thể được giữ riêng cho kỳ thi thật.
- Kiểm tra: focused ESLint, 9/9 test giao diện liên quan và build 72/72 routes đều đạt.

### 2026-09-16 - Tạo sổ tay Word hướng dẫn Scenario DVOR 1150A
- Tạo file Word 23 trang dành cho giám khảo và người xây dựng bài thực hành, giải thích toàn bộ vòng đời Scenario Parameters bằng tiếng Việt.
- Chèn 9 ảnh chụp thực tế từ DVOR 1150A Simulator, gồm trạng thái TEST/TST, quyền Examiner, cửa sổ Scenario Parameters, recovery controls, trạng thái IN PROGRESS, SOLVED và khôi phục sau khi kết thúc bài.
- Giải thích chi tiết Start policy, Success criteria, Student recovery controls, Preview, Station, Transmitter, Monitor limits, Monitor control, Monitor antennas, Monitor calibration, Monitor raw measurements và Monitor routing.
- Đã render và kiểm tra trực tiếp toàn bộ 23 trang; kiểm tra accessibility đạt 0 lỗi mức high, medium và low. File bàn giao: [Hướng dẫn xây dựng Scenario DVOR 1150A](output/word/DVOR1150A_Huong_dan_xay_dung_Scenario.docx).

### 2026-09-16 — Bổ sung hướng dẫn xây dựng Scenario DVOR 1150A
- Thêm tài liệu tiếng Việt hướng dẫn đầy đủ vòng đời Draft → Preview → Apply → Restore/End và cách kiểm tra trạng thái `IN PROGRESS`/`SOLVED`.
- Giải thích nhãn quyền `EXAMINER`, sự khác biệt với tài khoản PMDT `SEC3`/`SEC4`, cùng ý nghĩa của Start policy, Success criteria và Student recovery controls.
- Mô tả toàn bộ chín nhóm cấu hình từ Station, TX1/TX2, Monitor limits/control/antennas/calibration/raw measurements đến Monitor routing; bổ sung hai ví dụ công suất thấp và chuyển máy do Carrier VSWR.
- Tài liệu mới bám theo schema v1 hiện hành và được liên kết trực tiếp tại [hướng dẫn xây dựng Scenario](docs/simulators/dvor-1150a-scenario-authoring.md).

### 2026-09-14 — Đơn giản hóa tab Kịch bản và lưu sửa nhanh theo thiết bị
- Thay màn hình tile/card bằng một bảng phẳng duy nhất, nhóm theo năm module có adapter Scenario Parameters: DVOR 1150, DVOR 1150A, DME 1119A, DVOR 220 và DME 320.
- Mỗi nhóm thiết bị có nút `Thêm kịch bản` và input JSON riêng; file export từ Scenario trong simulator được parse theo đúng module trước khi ghi.
- Bấm từng scenario để mở hàng chi tiết và xem nội dung JSON; `Sửa nhanh` cho phép đổi tên, mô tả, độ khó rồi lưu lại qua API upsert, giữ nguyên mã và tham số kỹ thuật.
- Dữ liệu lưu theo khóa `moduleId + scenarioId`, nên scenario của thiết bị này không ghi đè thiết bị khác; import cùng mã trong cùng thiết bị sẽ cập nhật bản ghi cũ.
- Đã kiểm tra: focused ESLint, TypeScript, 46/46 test liên quan, build 72/72 routes, `git diff --check` và CodeGraph. Không chạy UI test.

### 2026-09-14 — Sửa nút Quay lại bị render trùng trên DME 320
- Bổ sung route `/simulator/software/dme-320` vào danh sách simulator đã có thanh `Quay lại` nội tuyến để AppShell không render thêm thanh quay lại chung.
- Giữ lại đúng một thanh công cụ kiểu DVOR 220 cho DME 320; không thay đổi logic scenario.
- Kiểm tra: focused ESLint, TypeScript, `git diff --check` và đồng bộ CodeGraph đều đạt. Không chạy test UI/build cho thay đổi hiển thị nhỏ này.

### 2026-09-14 — Đồng nhất thanh công cụ Scenario của DME 320 với DVOR 220
- Gộp nút `Quay lại` và cụm `Simulator Tools` vào cùng thanh nền xám đậm kiểu PMDT DVOR 220.
- Thêm toggle `Simulator Tools`, đưa `Scenario Parameters` vào cụm chức năng, giữ badge trạng thái scenario ở phía phải và bổ sung responsive/focus-visible cho màn hình hẹp.
- Nút quay lại dùng điều hướng App Router về trang chủ; không thay đổi logic scenario hay dữ liệu mô phỏng.
- Đã chạy focused ESLint, typecheck, `git diff --check` và `npm run build` thành công (72/72 routes). Không chạy UI test theo yêu cầu trước đó.

### 2026-09-14 — Hoàn thiện Scenario Parameters cho MOPIENS DME 320
- Bổ sung schema Scenario Parameters v1, preset Low Power/ERP, Pulse Spacing và HPA Fault; hỗ trợ import/export JSON và kho quản trị dùng chung tại `/authoring`.
- Bổ sung vòng đời `Apply → Restore/Reset/Reboot → End`, đánh giá Service/Monitor/Primary Alarm/Active Fault và preview detached qua engine DME 320 hiện hữu.
- Bổ sung editor theo nhóm Signal & Channel, Monitor & Limits, Power/Thermal, Faults và Advanced Raw; giữ nguyên công thức Peak Power/ERP, channel allocation, voting và alarm delay hiện có.
- Scenario là session-only: khóa Profile Save, không ghi fault/measurement override vào cấu hình; bảo toàn Draft/Running/Flash trước bài và trì hoãn hydrate server nếu response về muộn.
- Trong bài tập, Apply cấu hình không tự dịch ngưỡng Monitor theo setpoint mới để học viên có thể sửa đúng độ trễ theo ngưỡng đã soạn; ngoài scenario vẫn giữ cơ chế tự căn ngưỡng cũ. Thêm nút `Advance 1 s / 5 s` cho đồng hồ bài tập thủ công.
- Hướng dẫn thao tác, preset và ranh giới dữ liệu: [DME 320 Scenario Parameters](docs/simulators/dme-320.md#6-scenario-parameters-v1).

### 2026-10-19 — Điều chỉnh UI theo phản hồi trình duyệt (batch UI edits, chưa push)
- `/playground`: harness & error boundary đã commit/push trước đó (9c3b881, 5047857, ea0c9f0).
- Home showcase: eyebrow "Hệ thống thiết bị CNS", heading "Thực hành mô phỏng", xóa hint paragraph; nút "Sơ đồ khối" style giống "Mở simulator"; `rounded-full` trên `primaryButtonClassName`, `cnsButtonClass`, simulator-catalog & training-workspace buttons; canvas `#1f2937`; simulator card `#e5e7eb`; nút "Run" + thẻ ready/pending.
- Authoring page: cards xám + nhãn "Scenario Builder"/"Practice"; thêm thẻ VHF/VSAT.
- Scenario management workspace: header chỉ hiển thị shortName, mô tả 1 dòng, breadcrumb "back", eyebrow "KỊCH BẢN", xóa description p và schema v chip, "Thêm kịch bản"→"Thêm"; library controls "Cài đặt thư viện", "Lưu", hàng trống xám `#e5e7eb`; checkbox tròn custom.
- Xóa const `moduleDescriptions` không dùng (clear lint warning).
- Ô trống scenario → "Chưa có kịch bản"; nút lưu → text "Apply" (bỏ icon), hiệu ứng click `active:scale`.
- Nút "Lưu" và "Thêm" đổi nền cam `#ea580c` (hover `#c2410c`).
- `/review/dvor-1150a`: "Danh sách thiết bị"→"Back"; xóa nút "Thêm kịch bản"; mô tả 1 dòng (`whitespace-nowrap`); ô trống xám trắng `#e5e7eb`; nút "Bắt đầu" bo tròn tối đa, nền cam, hiệu ứng click.
- `/admin/scenario-exams`: 2 nút "Tạo kỳ thi" nền cam; ô trống "Chưa có kỳ thi phù hợp." nền xám trắng; heading "Kỳ thi Scenario"→"Quản lý kỳ thi".
- `/admin/scenario-exams/new`: section form nền `#e5e7eb`; text label `slate-800`; ô nhập liệu `!bg-white !text-slate-900`; heading "Tạo kỳ thi Scenario"→"Tạo kỳ thi mới"; xóa câu mô tả legacy; ngày nhập `dd/mm/yyyy`; nút Hủy xám đậm bo tròn; nút Tạo kỳ thi bỏ icon, nền cam.
- `/admin/scenario-exams/new`: section form nền `#e5e7eb`; text label `slate-800`; ô nhập liệu `!bg-white !text-slate-900`; heading "Tạo kỳ thi Scenario"→"Tạo kỳ thi mới"; xóa câu mô tả legacy; ngày nhập `dd/mm/yyyy`; nút Hủy xám đậm bo tròn; nút Tạo kỳ thi bỏ icon, nền cam.
- `/admin/scenario-exams/[id]`: badge availability flat (bỏ viền & nền màu), đặt bên phải tên kỳ thi; nút trạng thái (Mở/Khóa/Mở lại) gom cùng container header cố định vị trí; "Mở kỳ thi" xám đậm, "Khóa kỳ thi" xanh lá; "Tạo mã code" cam; checkbox module tròn; thẻ modul nền xám trắng; ô "Chưa có mã thí sinh" nền xám trắng; "Xuất danh sách PDF" bo tròn, nền xám trắng, text `slate-900`; thêm "File" đầu mô tả PDF; xóa khung viền thông báo upcoming/ended.
- Kiểm thử: `npx vitest run` (881 passed), `npm run typecheck` (sạch), `npm run lint` (sạch), `npm run build` (72/72 routes đạt).

### 2026-10-19 — Bổ sung hiệu ứng loading và sửa contrast hàng kịch bản (batch UI edits 2, chưa push)
- `/authoring/dvor-1150a` (scenario-management-workspace): hàng kịch bản trong bảng đổi nền `#e5e7eb`, text `slate-900`/`slate-600`, xóa `hover:bg-white/[0.04]`; các ô `td` và nút "Sửa nhanh"/"Tải JSON" (`!bg-slate-200 !text-slate-700 !border-slate-300`) tương phản trên nền xám.
- `/authoring/dvor-1150a` (scenario-library-controls): hàng kịch bản trong danh sách thư viện đổi nền `#e5e7eb`, text `slate-900`/`slate-600`, xóa `hover:bg-white/[0.04]`; các ô `td` và label checkbox (`border-slate-300 bg-white hover:bg-slate-100`) tương phản, bỏ viền vuông checkbox label.
- `/review/dvor-1150a` (operations-review-dashboard): hàng kịch bản nền `#e5e7eb`, text `slate-900`/`slate-600`, STT badge `slate-700`/`slate-200`/`slate-300`; nút "Bắt đầu" cam bo tròn; thêm hiệu ứng loading 1s (overlay mờ `backdrop-blur-sm`) trước khi mở simulator; thay `ButtonLink` bằng `<button>` + `useRouter`; cập nhật 2 test (link → button) và mock `next/navigation`.
- `/admin/scenario-exams`: hàng kỳ thi nền `#e5e7eb`, text `slate-600`/`slate-700`/`slate-900`; badge "Đã khóa" (neutral) text `slate-700`; nút mở `slate-300`/`white`/`slate-100`.
- `/simulator`: thêm framework hiệu ứng loading 1s (overlay mờ) khi bấm **Run** trước khi mở simulator; chuyển `SimulatorCatalog` sang client component; cập nhật test `operations-catalog.test.tsx` thêm mock `next/navigation`.
- `/student/scenario-exams`: nút "Vào phiên thi" đổi cam `#ea580c`; bỏ icon `Key` vuông trong tiêu đề.
- `/review` (training-workspace): module `pending` khóa click — thay `<Link>` bằng `<span>` xám `#d1d5db` với `aria-disabled="true"`.
- `/admin/scenario-exams` (scenario-exam-list): hàng kỳ thi nền `#e5e7eb`, text `slate-600`/`slate-700`/`slate-900`, badge tương phản, nút mở `slate-300`/`white`/`slate-100`.
- Cập nhật `scenario-data-table.tsx`: empty cell nền `#e5e7eb` text `slate-600`.
- Cập nhật test `operations-review-dashboard.test.tsx` thêm mock `next/navigation` và đổi `getByRole("link")` → `getByRole("button")`.
- Kiểm thử: `npx vitest run` (881 passed), `npm run typecheck` (sạch), `npm run lint` (sạch), `npm run build` (72/72 routes đạt).

### 2026-10-19 — Bổ sung skeleton loading, zebra striping, checkbox contrast và DifficultyBadge (batch UI edits 3, chưa push)
- `/authoring/dvor-1150a` (scenario-management-workspace): thay text loading bằng hiệu ứng skeleton (3 hàng placeholder `animate-pulse`); xen kẽ 2 màu nền `#f9fafb` ↔ `#d1d5db` giữa các kịch bản liên tục (tr, th, td); checkbox `checkboxClass()` đổi `border-white/20 bg-white/5` → `border-slate-400 bg-slate-200` để tương phản trên nền xám; dấu tích ✓ đổi sang xanh lá `#22c55e`.
- `/authoring/dvor-1150a` (scenario-library-controls): xen kẽ 2 màu nền `#f9fafb` ↔ `#d1d5db` giữa các kịch bản liên tục (tr, th, td).
- `/review/dvor-1150a` (operations-review-dashboard): xen kẽ 2 màu nền `#f9fafb` ↔ `#d1d5db` giữa các kịch bản; `DifficultyBadge` tăng tương phản: basic `#16a34a`, advanced `#ea580c`, intermediate `#ca8a04`, border opacity `0.4`.
- Kiểm thử: `npx vitest run` (881 passed), `npm run typecheck` (sạch), `npm run lint` (sạch), `npm run build` (72/72 routes đạt).

### 2026-10-19 — Skeleton loading, zebra striping mở rộng, DifficultyBadge, checkbox xanh (batch UI edits 4, chưa push)
- `/authoring/dvor-1150a` (scenario-management-workspace): thay text loading bằng skeleton (3 hàng placeholder `animate-pulse`); xen kẽ 2 màu nền `#f9fafb` ↔ `#d1d5db` (tr, th, td); checkbox `checkboxClass()` đổi `border-white/20 bg-white/5` → `border-slate-400 bg-slate-200`; dấu tích ✓ đổi sang xanh lá `#22c55e`.
- `/authoring/dvor-1150a` (scenario-library-controls): xen kẽ 2 màu nền `#f9fafb` ↔ `#d1d5db` (tr, th, td).
- `/review/dvor-1150a` (operations-review-dashboard): xen kẽ 2 màu nền `#f9fafb` ↔ `#d1d5db`; `DifficultyBadge` tăng tương phản: basic `#16a34a`, advanced `#ea580c`, intermediate `#ca8a04`, border opacity `0.4`.
- `/admin/scenario-exams` (scenario-exam-list): xen kẽ 2 màu nền `#f9fafb` ↔ `#d1d5db` giữa các hàng kỳ thi (tr, td).
- Kiểm thử: `npx vitest run` (881 passed), `npm run typecheck` (sạch), `npm run lint` (sạch), `npm run build` (72/72 routes đạt).

### 2026-10-19 — Chuyển tổng thể sang Light Gray Mode (trừ trang chủ & simulator)
- `src/lib/theme.ts`: `DEFAULT_APP_THEME` → `"light"`.
- `src/app/layout.tsx`: `data-theme="light"` mặc định + thêm `ThemeRouteSync` client component.
- `src/components/layout/theme-route-sync.tsx` (mới): Tự động set `data-theme="dark"` cho route `/` và `/simulator/*`, `data-theme="light"` cho các route còn lại.
- `src/styles/theme-tokens.css`: CNS design system tokens (`--cns-*`) giờ theme-aware — light values under `:root`/`[data-theme="light"]`, dark values under `[data-theme="dark"]`.
- Global replacement: Thay hardcoded dark colors (`#E6EDF5`, `#9AA9BC`, `#6B7A8D`, `#101922`, `#141f2a`, `#111a24`, `border-white/[0.0X]`, `bg-white/[0.0X]`) bằng `--cns-*` tokens và `black/[0.X]` trong ~15 file.
- Kiểm thử: `npx vitest run` (881 passed), `npm run typecheck` (sạch), `npm run lint` (sạch), `npm run build` (72/72 routes đạt).

### 2026-11-19 — Sửa lưu cấu hình khi khởi động lại ADS-B
- Bỏ `operatorUserId` khỏi request khi terminal chưa đăng nhập, tránh HTTP 400 do gửi `null`; giữ nguyên validation API dùng chung và dữ liệu lưu trong PostgreSQL.
- Thêm regression test cho hydrate cấu hình đã lưu khác mặc định → đăng nhập → Restart → PUT thành công, kiểm tra operator được lưu là `null`.
- Kiểm thử: regression test thất bại trước bản sửa và đạt sau bản sửa; 3 file focused Vitest (13 tests) đạt, `npm run lint`, `npm run typecheck` và production build (93/93 pages) đạt.
- Mở rộng bỏ operator `null` tại 5 caller persistence khác; tái hiện DME 320 Reboot trả 400 sau Apply chưa lưu Flash, thêm 5 regression tests (đỏ trước/sáng sau), 77 focused tests và lint/typecheck/build đạt; giữ nguyên API, gates và revision behavior.

### 2026-11-21 — DVOR 1150A G10 Fault History
- Giữ ba executive-alarm events với last-good từng MON và LCU/route trước transfer/shutdown; Older hoạt động, không còn số live/hardcode trong history. Bố cục Integral MON1 theo ảnh trạm33; MON2 chưa xác minh bằng ảnh.
- History chỉ trong session RAM, không đổi config/API/DTO hay DVOR1150/220. Chi tiết nguồn TM/HDCV, cách đánh số Integral/LCU, UTC/qualification timestamp, mismatch chưa mô hình và giới hạn reload: [audit §6.1j](docs/simulators/dvor-1150a-fidelity-audit.md#61j-g10--fault-history-bắt-giữ-trước-tác-động).
- Focused12 tests; focused+affected250 tests đạt. Review ảnh bắt lỗi đơn vị lặp ở spacer Prior, đã sửa, thêm regression và kiểm lại UI4 tests. Lint0error/hai warning navigation cũ, typecheck và build94/94 đạt. Successful API fixture/browser1440/390, ảnh/log `/home/ubuntu/out/g10/`; bổ sung ảnh alarm-pane390 cho horizontal scroll. PG không chạy vì persistence không đổi.

### 2026-11-21 — DVOR 1150A G11 Monitor Integrity / Test Generator
- Snapshot riêng từng MON cho Completed/In Process/TG; Updated không còn cố định, Apply giữ sample cũ đến lần đo mới. TG120s; initial Completed180s rồi cycle120s theo Q7/TM, có mặc định3-fail/voting/recovery và watchdog600s; không thêm control PMDT.
- Source/giới hạn tại [audit §6.1k](docs/simulators/dvor-1150a-fidelity-audit.md#61k-g11--monitor-integrity--test-generator-theo-chu-kỳ): startup60s, slot6s và neutral detector là quy ước đào tạo, không firmware/certification. Runtime chỉ trong RAM; config/API/DTO/schema và DVOR1150/220 không đổi. Khởi tạo độc lập G10; đã tích hợp main sau PR#48 trước khi push.
- Focused18/affected294 tests đạt; lint0error/hai warning navigation cũ, typecheck và build94/94 đạt. Đã sửa CSS làm cell rỗng vẫn xanh và label TG đè số; successful API fixture, ảnh1440/390 và log tại `/home/ubuntu/out/g11/`; PG không chạy vì persistence không đổi.
- Trước push đã merge main sau PR#48: audit G10 §6.1j/G11 §6.1k đều đã sửa, không trùng số mục. Giữ timestamp G10 qua slot clock và runtime voting/Enabled Monitors trong history; merged26file/324test, lint/typecheck/build đạt. Ảnh G11 chụp trước merge, surface không đổi; không kiểm ảnh mới Fault History.
- CI#49 phát hiện bốn keyer lifecycle assertions lệch do snapshot engine còn hai demo fault flags RMS/Integrity trong khi runtime G11 đã clear. Tái hiện local, chuẩn hóa baseline native (không đổi default dùng chung/không nới assertion), thêm regression baseline cũ bất biến; chín file/120 tests, changed-file ESLint và typecheck đạt.

> Dev note (2026-12-02): workspace setup verified — dev server + production DB tunnel working on instabox fleet.
