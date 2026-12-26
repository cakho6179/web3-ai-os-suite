# PRD, Startup Canvas & Kế hoạch Kiểm chứng — BoardThread / HardwareOS

> **Sản phẩm:** BoardThread / HardwareOS — Cyber-Physical Hardware–Firmware–BOM Digital-Thread Workspace  
> **Phiên bản tài liệu:** v1.0 (MVP Wedge & Validation Blueprint)  
> **Ghi chú minh bạch dữ liệu:** Các số liệu thị trường, chi phí NRE, respin PCB, desync EE/FW, lựa chọn linh kiện, lead time và tỷ lệ thất bại robotics là **dữ liệu thực chứng 2025–2026** đã kiểm chứng. Mọi con số tài chính dự phóng, giá bán, chi phí hạ tầng, điểm đánh giá Value Curve, SLA mục tiêu và mốc thời gian thực thi đều được gắn nhãn rõ ràng là *(ước tính)* hoặc *(giả định)*.

---

## 1. Đánh giá Cơ hội theo Khung `evaluating-startup-ideas`

Trước khi đi vào chiến lược, kiểm tra 4 tiêu chí cốt lõi để đảm bảo BoardThread giải quyết bài toán **"cháy nhà" (hair-on-fire)** có khả năng mở rộng venture-scale thay vì rơi vào ý tưởng "tarpit":

### 1.1 Mức độ cấp thiết của vấn đề (Problem Urgency)
- **Dữ liệu thực chứng:** Prototyping, sửa lỗi và làm lại phần cứng ngốn **42%–43% tổng ngân sách dự án** *(IEEE/sản xuất)*. Chi phí NRE cho thiết bị điện tử phức tạp từ **150K USD đến trên 1 triệu USD** trước sản xuất hàng loạt.
- **Tổn thất thời gian trực tiếp:** **>60%** đội phần cứng trượt tiến độ nghiêm trọng vì thiếu xác minh số sớm; mỗi lỗi mạch nhỏ (thiếu trở kéo lên I2C, sai trình tự nguồn PMIC, nhiễu RF) buộc **respin PCB mất 3–6 tuần**. Giai đoạn ghép nối và bring-up giữa EE và FW ngốn khoảng **30% tổng thời gian phát triển** vì hai nhóm giao tiếp qua file PDF sơ đồ rời rạc.
- **Tổn thất chuỗi cung ứng & quy mô vĩ mô:** Lựa chọn linh kiện quyết định tới **60% chi phí vòng đời sản phẩm**; lead time từng vọt lên **32 tuần**. Ở cấp chương trình *(McKinsey)*, khoảng **87% dự án robotics** thất bại không mở rộng qua pilot, trung bình mất trắng **~2.3 triệu USD** chi phí chìm.
- **Kết luận đánh giá:** Đây không phải công cụ "làm đẹp quy trình" (nice-to-have). Chỉ cần ngăn chặn **1 lần respin PCB (3–6 tuần)** hoặc **1 sự cố EOL trễ**, giá trị tiết kiệm đã gấp nhiều lần chi phí phần mềm hàng năm *(suy luận từ dữ liệu thực chứng)*.

### 1.2 Điểm bùng phát "Why Now" (Market Timing Inflections)
1. **Dòng vốn & nhu cầu vĩ mô mới:** YC Requests for Startups 2025–2026 ưu tiên mạnh **Physical AI, Robotics, hạ tầng điện/Data Center, AI cho air-gapped economy và chuỗi cung ứng công nghiệp** — kéo theo làn sóng đội ngũ phần cứng nhỏ cần giao hàng nhanh như phần mềm.
2. **Độ chín kỹ thuật kép (Neuro-Symbolic):** Hai năm trước, LLM không thể đọc chính xác bảng pin-mux 100 dòng trong PDF 1.000 trang và bịa thông số điện áp rất nguy hiểm. Hiện nay sự kết hợp **structural PDF parsing (Docling/PyMuPDF + VLM crop) + SMT Solver tất định (Z3) + AST parser (`tree-sitter`)** mới lần đầu cho phép kiểm chứng có trích dẫn tọa độ PDF đáng tin cậy.
3. **Biến động chuỗi cung ứng thường trực:** Rủi ro EOL/NRND và lead time kéo dài biến việc quản lý BOM tĩnh (Excel CSV) thành điểm chết vận hành.

### 1.3 "Schlep Blindness" & Lợi thế ngách ít người muốn làm
Nhiều startup AI né tránh bài toán phần cứng vì độ khó vận hành (schlep) lớn: phải parse `.kicad_sch` S-expression, đọc bảng errata rối rắm của hãng bán dẫn, hiểu quy ước Zephyr DTS / STM32 `.ioc`, kết nối API nhà phân phối và duy trì kỷ luật không bịa nguồn. Chính rào cản phức tạp này bảo vệ biên lợi nhuận cao và giảm cạnh tranh trực diện so với các sản phẩm AI sinh code web đại trà *(suy luận chiến lược)*.

---

## 2. Startup Canvas (Paweł Huryn)

*Phân tách rõ Phần A (9 yếu tố Chiến lược Sản phẩm) và Phần B (2 yếu tố Mô hình Kinh doanh).*

### Phần A — Chiến lược Sản phẩm (9 mục)

#### (1) Vision (Tầm nhìn)
Đưa phát triển phần cứng–firmware lên tốc độ và độ tin cậy của CI/CD phần mềm: **mỗi thay đổi trên sơ đồ mạch, mã firmware, datasheet hay chuỗi cung ứng đều được chứng minh tự động trước khi đặt sản xuất PCB.** Giá trị cốt lõi: *Bằng chứng trước cảm tính — Trích dẫn tận trang gốc — Tôn trọng tính tất định vật lý.*

#### (2) Market Segments (Phân khúc theo JTBD)

| Phân khúc | Jobs to Be Done (JTBD) | Ràng buộc & Nỗi đau | Thứ tự ưu tiên |
| :--- | :--- | :--- | :--- |
| **Segment 1 (Beachhead): Startup Robotics / IoT / Edge AI (5–50 người) dùng KiCad + STM32/ESP32/Zephyr** | "Giúp tôi kiểm tra sạch lỗi điện/pin-mux/errata và đồng bộ firmware trước khi gửi Gerber đi gia công để không cháy runway vì 1–2 lần respin." | Đội EE/FW cực mỏng (1–3 EE, 2–5 FW); không đủ ngân sách mua Teamcenter/Windchill; dùng công cụ mở (KiCad, GitHub, CSV) nên triển khai nhanh | **Ưu tiên #1 (Wedge ban đầu)** — Lý do: chu kỳ bán ngắn, không vướng thủ tục PLM doanh nghiệp, chấp nhận công cụ mới khi thấy bắt đúng lỗi thật, hệ sinh thái KiCad mở dễ tích hợp |
| **Segment 2: Công ty Hardware Scale-up & Mid-Market (50–300 người, thiết bị công nghiệp/y tế/EV nhẹ)** | "Ngăn chặn BOM drift, xử lý nhanh linh kiện NRND/EOL và giữ tri thức bring-up giữa các revision sản phẩm khi nhân sự thay đổi." | Dùng lẫn Altium Designer & KiCad; chịu áp lực chuẩn RoHS/REACH/EMC; tổn thất lớn nếu dừng chuyền vì thiếu 1 IC | **Ưu tiên #2** (mở rộng sau khi có connector Altium & public catalog lớn) |
| **Segment 3: OEM, Quốc phòng, Aerospace & Hạ tầng Điện/Data Center (Air-gapped)** | "Chạy kiểm định thiết kế–tuân thủ–firmware hoàn toàn trong mạng cô lập với audit trail đầy đủ, không để rò rỉ IP." | Bắt buộc on-prem/air-gapped, ITAR/ISO 26262, quy trình mua sắm dài; nhưng sẵn sàng trả ACV rất cao | **Ưu tiên #3** (khớp trực tiếp xu hướng YC RFS 2025–2026 về air-gapped economy & điện/công nghiệp) |

#### (3) Relative Costs (Định vị chi phí tương đối)
Chọn chiến lược **Khác biệt hóa Giá trị Độc đáo (Unique Value)**, không đua giá rẻ kiểu SaaS công cụ vẽ.
- Vì mỗi lần respin PCB mất **3–6 tuần** và NRE có thể từ **150K USD đến >1 triệu USD**, khách hàng không chọn công cụ rẻ nhất — họ chọn công cụ **bắt đúng lỗi đắt giá nhất với tỷ lệ báo giả (false positive) thấp và có bằng chứng PDF rõ ràng**.
- Tuy nhiên, chi phí biên vận hành trên mỗi khách hàng được giữ thấp nhờ **two-tier datasheet cache (`PUBLIC_CATALOG` chia sẻ theo SHA-256)** và **Z3 solver 0 token**.

#### (4) Value Proposition (Tuyên bố giá trị & Value Curve)

**Cho Beachhead (Startup Robotics/IoT/Edge AI):**
- **What before (Hiện trạng đau đớn):** EE vẽ KiCad, xuất PDF ném cho FW; review thiết kế thủ công trong phòng họp bằng Excel/PDF rời rạc; mở từng datasheet 300–1.000 trang bằng `Ctrl+F`; khi DigiKey báo hết hàng phải mất cả tuần tự tra chip thay thế và viết lại driver.
- **How (Cơ chế giải quyết):** Đồ thị sống nối trực tiếp `.kicad_sch` ↔ AST firmware C/DTS ↔ bảng ràng buộc trích từ PDF kèm bounding box ↔ API DigiKey/Octopart; bộ giải tất định Z3 kiểm tra điện áp/pin-mux/I2C/power sequencing và tự mở Draft PR firmware khi đổi chip.
- **What after (Kết quả mong muốn):** Phát hiện lỗi điện & lệch pin-mux trước khi order PCB, cắt giảm mạnh thời gian bring-up và phòng ngừa respin 3–6 tuần, phản ứng với sự cố EOL trong vài phút thay vì vài tuần *(mục tiêu giả định cần kiểm chứng thực tế)*.

**Alternatives & Value Curve** *(thang 1–5; điểm đánh giá chiến lược nội bộ — *(giả định)*)*:

| Tiêu chí giá trị | Quilter / DeepPCB | Flux.ai / siliXon | Violet Labs | Altium 365 / Teamcenter / Windchill | Review thủ công (Excel/PDF) | **BoardThread / HardwareOS** |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| Tự động đi dây PCB layout | **5** | 3 | 1 | 2 | 1 | 1 *(chủ ý không làm)* |
| Đọc sâu bảng PDF/errata có trích dẫn bbox | 1 | 2 | 1 | 1 | 2 | **5** |
| Xác minh vật lý/điện tất định (Z3/Rule) | 2 | 2 | 1 | 1 | 2 | **5** |
| Đồng bộ hai chiều schematic ↔ driver C/Rust/DTS | 1 | 1 | 2 | 1 | 1 | **5** |
| Mô phỏng thay chip EOL → BOM + PR firmware | 1 | 2 | 2 | 2 | 2 | **5** |
| Triển khai nhanh cho đội KiCad/Git (PLG) | 3 | **5** | 2 | 1 | **5** | **4** |
| Quản lý vòng đời PLM/ERP nặng đầy đủ | 1 | 1 | 3 | **5** | 1 | 2 *(tích hợp qua API)* |
| Khả năng chạy air-gapped cho OEM/Quốc phòng | 2 | 1 | 2 | 4 | **5** | **4** *(Giai đoạn 3)* |

#### (5) Explicit Trade-offs (Những gì CHỦ Ý KHÔNG LÀM)
Để giữ trọng tâm sắc bén và không bị phân tán nguồn lực:
1. **KHÔNG xây trình vẽ schematic hay PCB auto-router mới** — không cạnh tranh trực diện với KiCad, Altium, Quilter hay DeepPCB.
2. **KHÔNG thay thế ERP/PLM doanh nghiệp đầy đủ** (quản lý PO, kho xưởng, hóa đơn) — chỉ làm lớp suy luận kỹ thuật & đồng bộ API.
3. **KHÔNG cho phép AI tự sửa trực tiếp sơ đồ mạch hoặc auto-merge PR firmware vào `main`** — luôn giữ kỹ sư ở vòng phê duyệt (Human-in-the-loop).
4. **KHÔNG chạy mô phỏng SPICE/FEA/CFD toàn phần hay RF 3D EM solver** ở giai đoạn đầu — tập trung vào xác minh logic/điện/pin-mux/rail/thermal-derating/errata gây respin phổ biến nhất.
5. **KHÔNG hỗ trợ Altium/Cadence/Teamcenter trong MVP 6 tuần đầu** — chỉ làm sau khi wedge định dạng mở KiCad + STM32/ESP32 chứng minh xong giá trị.

#### (6) Key Metrics (Chỉ số đo lường cốt lõi)
- **North Star Metric (NSM):** Số **Design Revisions được kiểm định hoàn tất & ký duyệt (Verified Pre-Tapeout Revisions)** có tối thiểu 1 finding nghiêm trọng được sửa hoặc xác nhận an toàn mỗi tháng.
- **One Metric That Matters (OMTM — quý đầu):** **Tỷ lệ chính xác trích dẫn & finding hữu ích (Actionable Finding Rate)** trên các board KiCad thật — mục tiêu *(giả định)*: **100%** finding tự động có citation mở đúng trang/bbox PDF; **>= 80%** finding `BLOCKER`/`CRITICAL` được EE Lead đánh giá "hữu ích / thật sự cần xử lý".
- **Supporting Metrics *(mục tiêu giả định)*:**
  - *Time-to-First-Audit:* thời gian từ upload KiCad + firmware đến báo cáo đầu tiên (< 10 phút với datasheet đã cache).
  - *EOL-to-PR Turnaround:* thời gian từ cảnh báo EOL đến Draft PR firmware hợp lệ.
  - *Free-to-Paid Conversion & Logo Retention* theo chu kỳ revision phần cứng.

#### (7) Growth (Chiến lược tăng trưởng & Kênh phân phối)
- **Giai đoạn 1 — Product-Led Growth (PLG) từ cộng đồng mở KiCad/Embedded:**
  - Ra mắt công cụ CLI/GitHub Action miễn phí cho dự án KiCad mã nguồn mở (open-source robotics, drone, devboards).
  - Xuất bản **Open Hardware Errata & Pre-Flight Index** (SEO kỹ thuật thu hút EE/FW đang tìm lỗi IC cụ thể).
  - Tương tác trực tiếp qua cộng đồng KiCad Forum, Zephyr Discord, r/PrintedCircuitBoard, Hackathon phần cứng và các vườn ươm robotics.
- **Giai đoạn 2 — Sales-Led Growth (SLG) nhắm OEM / Mid-market / Defense:**
  - Chuyển đổi từ đội kỹ thuật đã tin cậy bản PLG sang gói Team/Enterprise theo chương trình phần cứng (high-ACV seat + SKU tier + gói air-gapped).

#### (8) Capabilities (Năng lực cần có: Build vs Partner)

| Năng lực | Quyết định | Lý do |
| :--- | :---: | :--- |
| Canonical Hardware Digital-Thread Schema & Cross-Module Flywheel | **BUILD** | Lõi khác biệt chiến lược |
| Zero-Hallucination Pipeline (Z3 rule packs + BBox citation verifier) | **BUILD** | Trực tiếp tạo dựng niềm tin EE/FW |
| Cầu nối hai chiều KiCad netlist ↔ Firmware AST + Draft PR generator | **BUILD** | Khắc phục đúng nỗi đau 30% bring-up desync |
| CAD/PCB editor & auto-router | **PARTNER / TÍCH HỢP** | Dùng KiCad (`kicad-cli`), về sau plugin Altium/OrCAD |
| Nguồn giá/tồn kho/lifecycle/compliance | **PARTNER / TÍCH HỢP** | DigiKey v4, Mouser, Octopart/Nexar API |
| PDF parsing nền tảng & LLM foundation models | **PARTNER / OSS** | Docling, PyMuPDF, `tree-sitter`, `z3-solver`, Claude/GPT/Gemini/vLLM |

#### (9) Can't/Won't Test (Tại sao đối thủ khó hoặc không muốn sao chép?)
Tính phòng thủ nằm ở **hệ lựa chọn gắn kết chặt chẽ**, không chỉ 1 tính năng đơn lẻ:
1. **PLM truyền thống (Altium 365 / Teamcenter / Windchill)** *không muốn* phá bỏ mô hình doanh thu kho file + license cồng kềnh để xây engine neuro-symbolic mở hiểu sâu code C/Rust/Zephyr; chu kỳ release chậm và khó làm nhẹ cho startup.
2. **Công cụ layout/AI mạch (Quilter, DeepPCB, Flux.ai)** tập trung vào hình học layout hoặc gợi ý schematic từ prompt; họ *không có* lõi đồng bộ firmware AST, nguồn supply-chain live drop-in và kiến trúc provenance Z3 giải quyết bài toán sau thiết kế.
3. **Middleware đồng bộ (Violet Labs)** tối ưu cho tích hợp bề mặt kiểu connector iPaaS; để đi xuống độ sâu trích bảng pin-mux/errata 1.000 trang và chứng minh ràng buộc vật lý bằng Z3 phải thiết kế lại toàn bộ mô hình dữ liệu.
4. **Hiệu ứng tích lũy dữ liệu (Compounding Moat):** `PUBLIC_CATALOG` được xác thực bởi hàng nghìn kỹ sư (mỗi lần sửa fact tăng chất lượng chung mà không lộ IP thiết kế) + `TENANT_PRIVATE` `DefectLesson` khóa chặt giá trị giữ chân qua từng đời sản phẩm.

---

### Phần B — Mô hình Kinh doanh (2 mục)

#### (10) Cost Structure *(tất cả con số là ước tính/giả định)*

| Hạng mục chi phí | Tính chất | Quy mô MVP (6 tuần) *(ước tính)* | Quy mô Tăng trưởng (12–18 tháng) *(ước tính)* |
| :--- | :--- | :--- | :--- |
| Nhân sự kỹ thuật (EE/FW domain + AI/backend) | Định phí (chủ đạo) | Founder-led / đội 2–4 người | Chiếm 60%–70% tổng chi phí vận hành |
| AI Inference & VLM Extraction | Biến phí (được cắt nhờ cache `PUBLIC_CATALOG` + Z3 0-token) | ~100–500 USD/tháng *(ước tính)* | ~5%–12% doanh thu *(mục tiêu biên gộp >= 78%–85%)* |
| Hạ tầng Cloud (Postgres+pgvector, MinIO/S3, Redis, Compute) | Bán biến phí | ~150–400 USD/tháng *(ước tính)* | Tăng tuyến tính theo số project/revision & lưu trữ PDF |
| API Distributor (DigiKey / Mouser / Octopart/Nexar) | Định phí + hạn mức | Free / developer tier | Gói thương mại ~1K–5K USD/tháng *(ước tính)* |
| Bảo mật, Kiểm toán (SOC 2) & Kênh GTM | Định phí tăng theo nấc | Rất thấp (community PLG) | Tăng mạnh khi vào Enterprise/Defense |

#### (11) Revenue Streams & Unit Economics — Đường tới 100 triệu USD ARR *(ước tính/giả định)*

**Mô hình định giá Value-Based (Seat + SKU/Board Tier):** bám sát quy mô giá trị rủi ro thay vì chỉ đếm ghế người dùng.

| Gói dịch vụ | Khách hàng mục tiêu | Mức giá dự kiến *(giả định)* | Giới hạn & Giá trị chính |
| :--- | :--- | :--- | :--- |
| **Open / Free** | Dự án open-source & đánh giá cá nhân | 0 USD | Public repos KiCad, giới hạn lượt parse PDF mới/tháng, public catalog cache |
| **Pro (Startup)** | Đội phần cứng seed 2–5 người | **350–500 USD/tháng** *(hoặc ~4.2K–6K USD/năm)* | 1 active board program, tối đa 5 seats, Pre-Flight Audit + EOL Alert + GitHub PR |
| **Team / Program** | Startup Series A–B & Mid-market | **25K–60K USD/năm** *(ACV mục tiêu ~36K USD)* | Nhiều board revisions, 10–25 seats, giới hạn 500–2.000 active SKUs, custom rule packs, Lab/HIL loop |
| **Enterprise / Air-Gapped** | OEM, Robotics lớn, Quốc phòng/Aerospace | **150K–400K+ USD/năm** *(ACV mục tiêu ~250K USD)* | On-prem / air-gapped appliance, local vLLM, Altium/PLM/ERP connectors, audit trail ITAR/ISO 26262, SLA & hỗ trợ kỹ sư ứng dụng |

**Kiểm tra tính khả thi toán học hướng tới 100 triệu USD ARR *(kịch bản giả định minh họa)*:**
- **Khối Team / Mid-market:** ~1.400 khách hàng × **36K USD ACV** = **50.4 triệu USD ARR**.
- **Khối Enterprise / Air-Gapped:** ~200 khách hàng × **250K USD ACV** = **50.0 triệu USD ARR**.
- **Tổng hợp:** **100.4 triệu USD ARR** — không đòi hỏi hàng trăm nghìn khách hàng nhỏ lẻ mà tập trung vào ~1.600 tổ chức kỹ thuật phần cứng–robotics–công nghiệp trên toàn cầu. *(Lưu ý: độ không chắc chắn lớn nhất là tốc độ mở rộng sang Enterprise/Air-Gapped và thời gian hoàn thành connector Altium/Teamcenter).*
- **Đơn vị kinh tế mục tiêu *(giả định)*:** Gross Margin **78%–85%** (nhờ chia sẻ `PUBLIC_CATALOG` và solver Z3 nội bộ), Payback CAC khối Team **< 12 tháng**, Net Revenue Retention **> 120%** khi khách hàng tăng thêm board program và chuyển sang SKU tier cao hơn.

---

## 3. PRD cho MVP Wedge (4–6 Tuần & Hackathon-Ready)

### 3.1 Phát biểu Wedge sắc gọn
Định dạng mở 100%: **`KiCad .kicad_sch` + `BOM CSV` + `STM32/ESP32 firmware repo` + `PDF datasheets thật` + `API DigiKey/Octopart`**  
Giá trị cốt lõi giao ngay trong 1 luồng demo khép kín:
1. **Digital Thread sống** kết nối component ↔ net/pin ↔ firmware pin-mux/driver ↔ datasheet facts ↔ vendor lifecycle.
2. **Datasheet Pre-Flight Auditor** có **trích dẫn chính xác trang PDF & bounding box** (dựa trên pipeline Docling + PyMuPDF + Z3).
3. **Mô phỏng thay chip EOL** tự động xác minh tương thích điện, đồng bộ lại giá/compliance BOM và mở **Draft PR cập nhật firmware**.

### 3.2 Scope In vs. Explicit Scope Out

| **Scope In (Bắt buộc trong MVP 4–6 tuần)** | **Explicit Scope Out (KHÔNG làm trong MVP)** |
| :--- | :--- |
| Import `.kicad_sch` + `kicad-cli` netlist + BOM CSV (1 board/revision mỗi luồng demo) | Import Altium `.SchDoc`, Cadence OrCAD/Allegro, Gerber/PCB 3D |
| Parse firmware Git repo: `STM32CubeMX .ioc` + C HAL/driver headers, `ESP-IDF` cơ bản hoặc `Zephyr .dts` mẫu | Hỗ trợ toàn bộ ngôn ngữ/RTOS tùy biến (RTOS nội bộ, VHDL/Verilog FPGA, Rust PAC đầy đủ) |
| Ingestion PDF datasheet thật (Docling + PyMuPDF + lưu `page_number` & `bbox`), hỗ trợ xem highlight gốc | Trích xuất tự động biểu đồ sóng phức tạp/sơ đồ mạch trong PDF 2.000 trang không có bảng |
| ~10–15 Deterministic/Z3 Rules cốt lõi: điện áp pin/rail, thiếu trở kéo lên I2C, pin-mux conflict, thiếu tụ decoupling/power pin, errata match cơ bản | SPICE transient simulation, kiểm tra EMC/RF 3D, FEA cơ học/nhiệt 3D |
| Adapter DigiKey API (hoặc Octopart/mock snapshot có dán nhãn khi offline demo) + mô phỏng thay thế 1 cảm biến/IC thông dụng | Đồng bộ ERP mua hàng, quản lý tồn kho nhà máy, tạo PO tự động |
| Tự động tạo Draft PR cập nhật cấu hình pin/địa chỉ/thanh ghi + delta BOM CSV | Auto-merge PR, tự sửa trực tiếp file `.kicad_sch` |
| Human Sign-off cho các `DatasheetFact` có `confidence < 0.90` *(ngưỡng giả định)* | Triển khai air-gapped đầy đủ, SSO/SAML, chứng nhận SOC 2/ITAR |

### 3.3 Ba Core User Flows Chi tiết

#### Flow 1 — Ingest Dự án Mở & Dựng Digital Thread / Contract Diff
- **Trigger:** Kỹ sư EE hoặc FW tạo Project mới, tải lên `.kicad_sch` (hoặc repo GitHub chứa project KiCad), `BOM.csv`, URL/branch firmware STM32/ESP32 và các PDF datasheet tương ứng.
- **System Processing:**
  1. `kicad-cli` xuất netlist cấu trúc → tạo nodes `COMPONENT`, `SCHEMATIC_PIN`, `NET`, `POWER_RAIL` và edges.
  2. `FirmwareAstAdapter` (`tree-sitter-c` + `.ioc`/`.dts` parser) trích `FIRMWARE_PIN_CONFIG`, `DRIVER_SYMBOL` (bao gồm `I2C addr`, `GPIO mode`, tên net macro).
  3. `NetlistContractReconciler` so khớp 2 chiều pin/net/firmware → phát hiện xung đột (ví dụ chân `PA9` nối `UART_TX` trên KiCad nhưng `.ioc` cấu hình `I2C_SCL`, hoặc sai pull-up mode).
- **UI / Output:** Đồ thị tương tác React Flow hiển thị 3 lớp (Power/Component/Net/Firmware) với badge màu tại các cạnh bị lệch hợp đồng; bảng đối chiếu side-by-side Schematic Pin ↔ Firmware Config.
- **Success Criteria:** Hoàn tất dựng đồ thị cho board mẫu (~50–150 linh kiện) trong **< 60 giây *(ước tính)***; phát hiện chính xác 100% các xung đột pin-mux đã cài sẵn trong bộ test kiểm chuẩn.

#### Flow 2 — Pre-Flight Physics & Errata Audit (Zero-Hallucination PDF Citations)
- **Trigger:** Sau Flow 1 (hoặc khi kỹ sư bấm **"Run Pre-Flight Audit"** trên một revision).
- **System Processing:**
  1. Đối chiếu SHA-256 của PDF datasheet với `PUBLIC_CATALOG`; nếu chưa có, chạy Docling + PyMuPDF trích bảng `Absolute Max Ratings`, `Operating Range`, `Pin-Mux`, `Errata` kèm tọa độ `bbox`.
  2. Nạp facts đã đạt ngưỡng tin cậy (hoặc được human sign-off) vào `Z3ElectricalRuleSolver` kiểm tra các rule cốt lõi (quá áp IO, thiếu/sai giá trị trở kéo lên I2C, power sequencing order, errata trigger).
  3. `GroundedExplanationComposer` diễn giải ngắn gọn proof từ Z3 kèm `[cite:span_id]`; `CitationBoundsVerifier` hậu kiểm hash trích dẫn.
- **UI / Output:** Danh sách `Audit Findings` xếp theo `BLOCKER` / `CRITICAL` / `WARNING`. Khi bấm vào một finding, **split-pane PDF Viewer tự mở đúng trang, cuộn tới đúng bảng và vẽ khung highlight vàng quanh ô dữ liệu gốc**. Hiện nút *Confirm Fact* / *Waive with Rationale* cho kỹ sư.
- **Success Criteria:** **100%** finding hiển thị trong UI mở được đúng trang và bbox PDF hợp lệ; **0%** giá trị pinout/điện áp bịa đặt không có nguồn gốc PDF.

#### Flow 3 — Sự cố EOL → Mô phỏng Drop-In → Đồng bộ BOM & Draft PR Firmware
- **Trigger:** Adapter nhà phân phối (DigiKey/Octopart) trả về trạng thái `NRND`/`EOL`/`LTB` hoặc lead time vượt ngưỡng cho 1 MPN trên BOM (ví dụ cảm biến IMU `U3`), hoặc kỹ sư chủ động chọn **"Simulate Replacement"**.
- **System Processing:**
  1. `DropInImpactSimulator` truy vấn ứng viên cùng package/footprint, lọc tồn kho, giá theo bậc và trạng thái RoHS.
  2. Tự động gọi M3 (`Z3ElectricalRuleSolver`) đối chiếu điện áp `VDD`/`VDDIO`, dòng đỉnh và errata của ứng viên mới.
  3. Tự động gọi M2 so khác biệt bảng thanh ghi/địa chỉ I2C (`driver diff`), sinh unified diff tối thiểu cho file config/driver.
  4. Tự động gọi M1 tính delta chi phí BOM và tái kiểm tra tuân thủ RoHS/nhiệt độ công nghiệp.
- **UI / Output:** Bảng so sánh ứng viên side-by-side (Tương thích điện | Delta giá/unit | Tồn kho & Lead time | Rủi ro Firmware | Tuân thủ RoHS); nút **"Create Draft PR & Update BOM"** mở nhánh Git thật chứa bản vá code + ghi chú trích dẫn PDF.
- **Success Criteria:** Kỹ sư thấy rõ tác động liên phòng ban (EE + FW + Procurement) trong **< 2 phút *(ước tính)*** và kiểm tra được Draft PR mở trên GitHub mà không sửa nhầm các file ngoài phạm vi.

### 3.4 Yêu cầu Chức năng (FR) & Phi chức năng (NFR)

#### Yêu cầu Chức năng (FR)
- **FR-01:** Nhập được dự án KiCad (`.kicad_sch` + BOM CSV) và tái tạo chính xác graph linh kiện, chân, net và power rail.
- **FR-02:** Phân tích mã firmware STM32 (`.ioc` + C headers) / ESP32 / Zephyr `.dts` và tự động ghép ánh xạ `BINDS_FIRMWARE_PIN` với net phần cứng.
- **FR-03:** Trích xuất có cấu trúc bảng thông số điện, pin-mux và errata từ PDF thật kèm `page_number`, `bbox` chuẩn hóa và `raw_excerpt`.
- **FR-04:** Cung cấp màn hình duyệt Human Sign-off cho mọi `DatasheetFact` có `confidence_score < 0.90` *(ngưỡng giả định)* trước khi dùng làm cổng chặn tapeout.
- **FR-05:** Thực thi tất định các kiểm tra cốt lõi bằng rule engine / `z3-solver` (voltage tolerance, I2C pull-up bounds, pin-mux exclusivity, power sequencing cơ bản, errata conditions).
- **FR-06:** Hậu kiểm trích dẫn tự động (`CitationBoundsVerifier`): từ chối xuất mọi khẳng định kỹ thuật thiếu `span_id` hợp lệ hoặc lệch SHA-256.
- **FR-07:** Tra cứu lifecycle, giá, tồn kho, lead time từ DigiKey/Octopart adapter và gắn cờ rủi ro `NRND`/`EOL`/lead-time cao trên BOM.
- **FR-08:** Mô phỏng thay thế linh kiện drop-in và xuất báo cáo tác động hợp nhất (điện + errata + BOM cost delta + RoHS + firmware diff).
- **FR-09:** Tạo Draft Pull Request thật trên GitHub/GitLab kèm unified diff tối thiểu và mô tả chứa trích dẫn trang PDF gốc.
- **FR-10:** Ghi log `AuditFinding` và `HumanSignOff` gắn với bộ đôi revision bất biến `(kicad_sha256, fw_commit_sha)`; tự đánh dấu `STALE` khi có commit mới.

#### Yêu cầu Phi chức năng (NFR) *(các chỉ số hiệu năng là mục tiêu ước tính)*
- **NFR-01 (Độ trung thực trích dẫn):** **100%** con số thông số kỹ thuật hiển thị trong báo cáo audit phải truy xuất ngược được về `provenance_span` trên PDF thật hoặc dòng code/netlist nguồn. **0%** thông số pinout tự suy diễn không nhãn cảnh báo.
- **NFR-02 (Tính tất định & Tái lập):** Chạy lại `Z3ElectricalRuleSolver` trên cùng `(revision_id, verified_facts)` phải cho cùng tập kết quả và cùng `proof_payload` **100%**.
- **NFR-03 (Hiệu năng kiểm định):**
  - Parse netlist KiCad + AST firmware (< 150 linh kiện): **<= 30–60 giây** *(ước tính)*.
  - Audit với datasheet đã cache: **<= 30 giây** *(ước tính)*.
  - Audit lần đầu có parse 1 PDF mới (100–300 trang, chỉ ưu tiên trang pin-mux/electrical/errata): **<= 3–5 phút** *(ước tính)*.
- **NFR-04 (Bảo mật & Cách ly):** Bật PostgreSQL RLS, tách bạch `PUBLIC_CATALOG` và `TENANT_PRIVATE`, không gửi file `.kicad_sch` hay mã nguồn khách hàng vào cache dùng chung.
- **NFR-05 (Chi phí AI có trần):** Tự động áp dụng `monthly_token_budget` và dedup PDF bằng SHA-256; khi hết budget, vẫn chạy được toàn bộ parse CAD + Z3 rules trên facts đã cache.
- **NFR-06 (Khả năng giải thích):** Mọi báo cáo lỗi phải hiển thị đủ 3 thành phần: *Vi phạm gì*, *Chứng minh/ngưỡng gốc ở trang PDF nào*, *Hành động đề xuất*.

### 3.5 Kịch bản Live Demo 3 Phút (Mốc 0:00–3:00)

*Bối cảnh demo: 1 board Robotics/Sensor Hub thật thiết kế bằng **KiCad** + repo firmware **STM32/ESP32/Zephyr** + PDF datasheet gốc, có cài sẵn 2 lỗi thực tế (1 thiếu/sai trở kéo lên I2C hoặc lệch điện áp IO, 1 lệch pin-mux/errata) và 1 cảm biến IMU bị gắn trạng thái `EOL`.*

| Mốc thời gian | Thao tác trên màn hình | Thông điệp thuyết trình (Voiceover) | Điểm nhấn "WOW" |
| :--- | :--- | :--- | :--- |
| **0:00–0:25** | Chiếu 1 slide ngắn nêu số liệu thực chứng (42–43% ngân sách làm lại, 3–6 tuần/lần respin, 30% thời gian kẹt bring-up) rồi chuyển ngay sang workspace BoardThread. | "Kỹ sư phần cứng không thiếu công cụ vẽ mạch. Họ mất 3–6 tuần respin và 30% thời gian bring-up vì sơ đồ, datasheet PDF 1.000 trang và code firmware hoàn toàn không nói chuyện với nhau." | Vào thẳng vấn đề thật, không lan man |
| **0:25–0:55** | Mở Digital Thread của board KiCad thật: phóng to đồ thị liên kết `U3 (IMU)` ↔ `I2C1_SDA/SCL` ↔ `VDDIO_1V8` ↔ dòng code trong file `.ioc`/`.dts`. | "Đây là mạch KiCad thật và repo firmware thật. BoardThread tự dựng đồ thị sống hai chiều — không ai phải nhập tay vào Excel." | Thấy ngay mối nối **schematic ↔ firmware** sống động |
| **0:55–1:40** | Bấm **Run Pre-Flight Audit**. 2 finding `BLOCKER`/`CRITICAL` bật lên: (1) lỗi trở kéo lên I2C / mismatch điện áp IO và (2) xung đột pin-mux giữa KiCad & firmware. Click vào finding → **split-pane PDF tự nhảy đúng trang datasheet gốc và highlight khung vàng đúng ô số liệu**. | "Không phải AI đoán mò. Mọi thông số được trích kèm tọa độ bbox PDF, sau đó chứng minh bằng bộ giải toán học tất định Z3. Click vào đây để xem tận mắt trang datasheet gốc." | **Zero-hallucination moment**: highlight đúng ô bảng PDF + proof Z3 |
| **1:40–2:30** | Chuyển sang tab **Supply Chain**: cảnh báo đỏ `EOL` hiện trên cảm biến IMU. Bấm **Simulate Replacement** → chọn chip thay thế gợi ý → hệ thống chạy lại Z3 (Pass điện áp & RoHS), hiện delta giá BOM và phát hiện đổi địa chỉ I2C / `WHO_AM_I` → bấm **Create Draft PR**. | "Khi DigiKey báo EOL, thay vì mất 2 tuần họp giữa mua hàng, EE và FW, BoardThread kiểm tra ngay tương thích điện, cập nhật giá BOM và tự mở Draft PR vá driver firmware." | **Cross-module flywheel** chạy liền mạch trong 40 giây |
| **2:30–3:00** | Mở tab **GitHub Draft PR** thật vừa được tạo (hiển thị diff code nhỏ gọn + link trích dẫn PDF + nút duyệt của kỹ sư) và màn hình ghi nhận HIL/Lab check. | "Từ PCB đến firmware và chuỗi cung ứng trên một đồ thị sống duy nhất — với con người luôn nắm quyền phê duyệt cuối cùng. Đó là BoardThread." | Kết thúc bằng **artifact thật (GitHub PR)** kiểm chứng được |

---

## 4. Kế hoạch Kiểm chứng Thị trường (2-Week Validation Experiments)

*Áp dụng nguyên tắc `evaluating-startup-ideas`: kiểm chứng cầu thật (willingness-to-pay & thay đổi hành vi) trước khi đổ nhiều tháng viết code mở rộng.*

### 4.1 Ba Giả định Sống còn (Riskiest Assumptions)

| # | Giả định sống còn | Loại rủi ro | Vì sao có thể sai? |
| :--- | :--- | :--- | :--- |
| **A1** | Kỹ sư EE/FW của startup dùng KiCad chịu chia sẻ `.kicad_sch` + repo firmware lên một công cụ bên thứ ba (đám mây VPC hoặc runner cục bộ) để audit trước khi order PCB. | **Adoption / Trust** | Lo ngại rò rỉ IP phần cứng dù là startup nhỏ; thói quen chỉ review nội bộ bằng PDF |
| **A2** | Pipeline trích xuất PDF + Z3 đủ chính xác để **bắt được >= 1 lỗi thiết kế hoặc desync thực sự có giá trị** với tỷ lệ nhiễu (false positive) đủ thấp khiến EE Lead không bỏ ngang sau 1 lần dùng. | **Technical Value** | Datasheet quá đa dạng; nếu báo 30 cảnh báo rác để bắt 1 lỗi thật, kỹ sư sẽ tắt công cụ |
| **A3** | Đội ngũ sẵn sàng **trả tiền thật** (hoặc ký LOI/pilot trả phí nhỏ) cho vòng lặp *Pre-Flight Audit + EOL Replacement & Firmware PR*, chứ không chỉ khen "hay đấy" một cách lịch sự. | **Willingness to Pay** | Startup seed có thể tự làm thủ công nếu tần suất respin/EOL quá thấp hoặc ngân sách chặt |

### 4.2 Ba Thí nghiệm Chi phí Thấp trong 2 Tuần

#### Thí nghiệm 1 — Concierge Pre-Tapeout Design Review (Kiểm chứng A1 & A2)
- **Thực hiện:** Mời **3–5 startup Robotics/IoT/Edge AI dùng KiCad** (có thể thực hiện qua NDA đơn giản) gửi 1 board đang chuẩn bị đặt mạch (hoặc board revision cũ đã từng có lỗi để test ngược). Chạy kết hợp tool prototype + rà soát thủ công của nhóm (concierge) trong 48 giờ, trả lại báo cáo dạng finding + highlight PDF + diff firmware.
- **Ngưỡng Pass / Fail *(giả định)*:**
  - **PASS:** Tối thiểu **3/5 đội** đồng ý gửi file thật; bắt được ít nhất **1 lỗi thật hoặc mismatch EE/FW có ích** trên >= 3 board; kỹ sư đánh giá **>= 80% finding ở mức Critical** là đáng hành động (không phải rác).
  - **FAIL:** < 2/5 đội chịu chia sẻ file dù có NDA/local option → *pivot ngay sang CLI/local-only architecture sớm*; hoặc > 50% cảnh báo bị đánh giá là nhiễu → *dừng mở rộng module mới, thu hẹp rule pack*.

#### Thí nghiệm 2 — 20 Cuộc Phỏng vấn Sâu EE Lead / FW Lead / Hardware Founder (Kiểm chứng A1 & A3)
- **Phương pháp:** Kịch bản Mom Test (hỏi quá khứ thật, KHÔNG hỏi "anh/chị có mua sản phẩm này không?"). Mục tiêu: **7 EE Leads, 7 FW Leads, 6 Hardware Founders/VPs**.
- **Câu hỏi trọng tâm:**
  1. "Lần gần nhất đội bạn phải respin PCB hoặc trễ bring-up hơn 1 tuần là vì lỗi gì? Đã tốn bao nhiêu tuần/tiền và tại sao review trước đó bỏ sót?"
  2. "Lần gần nhất một con chip báo EOL/NRND hoặc hết hàng trên DigiKey, luồng trao đổi từ mua hàng sang EE sang FW diễn ra như thế nào?"
  3. "Hiện tại mỗi khi đổi chân MCU hoặc sửa schematic, FW biết bằng cách nào? Đã xảy ra sai khác file `.ioc`/`.dts` so với mạch thật bao nhiêu lần?"
  4. "Bạn có chấp nhận tải file `.kicad_sch` lên công cụ cloud cô lập nếu có chứng nhận cách ly không, hay bắt buộc chạy CLI/on-prem cục bộ?"
  5. "Ngân sách hiện tại bạn trả cho Altium/KiCad plugins, phần mềm QA/BOM hoặc dịch vụ design review ngoài là bao nhiêu mỗi năm?"
- **Ngưỡng Pass / Fail *(giả định)*:**
  - **PASS:** **>= 12/20** người kể được sự cố cụ thể trong 6 tháng qua gây trễ >= 2 tuần liên quan đến *lỗi mạch cơ bản/errata, desync EE/FW hoặc EOL*; **>= 8/20** nêu rõ sẽ giao quyền pilot thử nếu công cụ chạy được trên KiCad/Altium của họ.
  - **FAIL:** Đa số chỉ coi là "phiền nhẹ" và chưa từng chịu respin/delay đáng kể → *đánh giá lại phân khúc beachhead*.

#### Thí nghiệm 3 — Pilot Letter of Intent (LOI) / Pre-order Test (Kiểm chứng A3)
- **Thực hiện:** Với 5 đội tham gia Concierge Review (và các lead nóng từ 20 phỏng vấn), đề xuất rõ gói **Pilot 60 ngày có trả phí nhỏ *(ví dụ giả định: 500–1.500 USD/board program hoặc LOI chuyển đổi sang 350–500 USD/tháng nếu đạt tiêu chí thành công)***.
- **Ngưỡng Pass / Fail *(giả định)*:**
  - **PASS:** Tối thiểu **2 đội** ký pilot trả phí hoặc LOI rõ ràng kèm cam kết ngày đưa board revision kế tiếp vào chạy.
  - **FAIL:** 0 đội chịu trả phí/ký LOI dù đã thấy kết quả Concierge Review miễn phí → *tìm lại pain point đắt giá hơn (ví dụ dịch sâu về firmware bring-up hoặc compliance documentation).*

---

## 5. Phân tích Rủi ro Pre-Mortem

> **Giả định Pre-Mortem:** Giả sử BoardThread ra mắt sau 6 tuần (và mở rộng 6 tháng sau đó) nhưng **thất bại** — kỹ sư không quay lại dùng, khách hàng không chịu trả tiền, uy tín kỹ thuật bị tổn hại. Quay ngược thời gian để phân loại rủi ro:

### 5.1 Tigers (Rủi ro thực sự, có bằng chứng/logic rõ)

#### Mức độ: `Launch-Blocking` (Phải giải quyết trước khi ra mắt / pilot)
1. **T1 — Ảo giác thông số pinout/điện áp hoặc sai trích dẫn PDF (`Hallucination Trust Kill`):** Một lần báo sai chân nguồn/I2C hoặc trỏ sai trang PDF sẽ khiến EE Lead mất niềm tin vĩnh viễn và xóa sản phẩm.
2. **T2 — Nhiễu cảnh báo quá cao (`False-Positive Fatigue`):** Nếu mỗi board hiện 40 cảnh báo vặt không đúng ngữ cảnh (ví dụ cảnh báo thiếu trở kéo lên I2C dù trở nằm trong MCU internal pull-up hoặc khối sub-sheet khác), kỹ sư sẽ phớt lờ toàn bộ.
3. **T3 — Lo ngại rò rỉ IP phần cứng ngăn cản adoption (`IP Security Friction`):** Khách hàng từ chối tải `.kicad_sch` và firmware độc quyền lên cloud lạ dù ở quy mô startup.
4. **T4 — Parse lỗi cấu trúc `.kicad_sch` phức tạp (hierarchical sheets, multi-unit symbols) & firmware thực tế:** Không dựng được netlist chính xác dẫn tới cả 5 module bên dưới đều sai theo ("garbage in, garbage out").

#### Mức độ: `Fast-Follow` (Giải quyết trong 30 ngày sau launch/MVP)
5. **T5 — Độ phủ hạn chế ngoài hệ KiCad/STM32/ESP32:** Đội mid-market dùng Altium Designer hoặc Zephyr/Rust phức tạp sẽ bị kẹt nếu không sớm có roadmap connector rõ ràng.
6. **T6 — Độ trễ & giới hạn rate-limit từ API nhà phân phối:** DigiKey/Mouser/Octopart thay đổi schema hoặc hết quota trong lúc nhiều người chạy mô phỏng EOL cùng lúc.
7. **T7 — Quyền truy cập & quy định tạo PR quá phiền với team bảo mật:** Một số đội không muốn cấp quyền ghi GitHub repo ngay từ lần thử đầu.

#### Mức độ: `Track` (Theo dõi sau launch)
8. **T8 — Khác biệt đơn vị/nhãn nhiệt độ/derating giữa các hãng bán dẫn:** Cần bổ sung dần quy ước ngoại lệ vào `DatasheetConstraintNormalizer`.
9. **T9 — Cạnh tranh tương lai từ Altium/Flux/Quilter bổ sung tính năng AI đọc PDF:** Quan sát nhịp ra mắt tính năng đối thủ và giữ lợi thế chiều sâu neuro-symbolic + cross-module flywheel.

### 5.2 Paper Tigers (Lo ngại phóng đại, không đáng dồn nhiều nguồn lực lúc đầu)
- **PT1 — "Khách hàng đòi tự động đi dây PCB ngay trong ngày đầu":** Sai trọng tâm. Đội dùng KiCad/Altium đã có công cụ layout (hoặc thuê Quilter). Giá trị lõi của BoardThread là *chặn lỗi trước layout & đồng bộ firmware/BOM*, không phải vẽ dây.
- **PT2 — "Phải có 100.000 MPN trong catalog ngay mới bán được":** Thực tế mỗi dự án startup chỉ có **10–30 IC chủ chốt** (MCU, PMIC, IMU, transceiver, driver). On-demand extraction + cache tăng dần theo khách hàng thật đã đủ tạo giá trị lớn mà không cần pre-crawl toàn bộ ngành bán dẫn.
- **PT3 — "Cần hỗ trợ mô phỏng SPICE/3D RF mới thuyết phục được EE":** Dữ liệu thực chứng cho thấy nhiều lần respin 3–6 tuần xuất phát từ các lỗi logic/hệ thống cơ bản (pull-up I2C, trình tự PMIC, pin-mux desync, errata bỏ sót) — xác minh bằng Z3 & rule tất định nhanh hơn và dễ kiểm chứng hơn.

### 5.3 Elephants (Mối lo ngầm chưa được thảo luận đủ — cần điều tra)
- **E1 — Chu kỳ mua board không đều (Episodic Usage):** Startup nhỏ có thể chỉ order PCB 2–3 lần/năm. Liệu họ có trả phí subscription hàng tháng liên tục hay chỉ mua theo từng đợt rồi hủy? → *Điều tra trong 20 phỏng vấn & thử gói per-program/annual kết hợp giám sát EOL liên tục mỗi tuần để tạo tần suất quay lại tự nhiên.*
- **E2 — Ai là người cầm ngân sách thực sự (EE Lead vs FW Lead vs Founder)?** EE sợ respin, FW ghét bring-up kẹt, Procurement sợ EOL — nhưng nếu chia rẽ quyền lợi không rõ người ký duyệt chi phí, deal sẽ bị treo. → *Kiểm tra ngay ở Thí nghiệm 3 (Pilot LOI).*
- **E3 — Trách nhiệm pháp lý khi bỏ sót lỗi (`Liability Risk`):** Nếu công cụ gắn nhãn "Pass" nhưng board vẫn lỗi mạch (do giới hạn rule pack chưa phủ RF/EMI), ai chịu trách nhiệm? → *Thiết kế ngôn ngữ rõ "Verified against N checked rules — NOT a full sign-off replacement", điều khoản dịch vụ rõ ràng và hiển thị danh sách vùng chưa kiểm tra (coverage gap).*

### 5.4 Bảng Action Plan cho Mọi `Launch-Blocking` Tiger

| Risk ID | Mô tả rủi ro | Biện pháp giảm thiểu cụ thể | Chủ sở hữu (Vai trò) | Mốc hoàn thành *(ước tính)* |
| :---: | :--- | :--- | :--- | :--- |
| **T1** | Ảo giác thông số pinout/điện áp hoặc sai trích dẫn PDF | Cưỡng chế pipeline Zero-Hallucination 4 bước: Docling+PyMuPDF+bbox → ngưỡng `confidence >= 0.90` + Human Sign-off → Z3 solver tất định → `CitationBoundsVerifier` hậu kiểm SHA-256 trước khi render. Tuyệt đối không hiển thị con số không gắn được bbox PDF gốc | **AI/Extraction Lead & Backend Architect** | Cuối **Tuần 3** (trước khi chạy Concierge Review) |
| **T2** | Nhiễu cảnh báo quá cao gây bỏ dùng | Khởi đầu hẹp với **10–15 rule độ chính xác cao nhất** (thiếu/sai pull-up I2C tính cả internal pull-up & hierarchical sheet, quá áp VDDIO/IO, xung đột pin-mux, errata khớp đúng revision). Đo lường precision trên 3–5 board thật; tắt hoặc hạ về `INFO` mọi rule có false positive > 20% *(giả định)* | **EE Domain Lead / Rule Engineer** | Cuối **Tuần 4** (tinh chỉnh qua dữ liệu thật) |
| **T3** | Lo ngại rò rỉ IP phần cứng ngăn cản adoption | Thiết kế sẵn chế độ **Local Docker Compose** ngay từ MVP; với cloud pilot cung cấp NDA chuẩn, RLS + KMS tách biệt tuyệt đối `TENANT_PRIVATE` và `PUBLIC_CATALOG`, tùy chọn chạy với dữ liệu ẩn tên dự án | **Security / Platform Lead** | Cuối **Tuần 2** (kiến trúc) & **Tuần 5** (kiểm chứng triển khai cục bộ) |
| **T4** | Parse lỗi `.kicad_sch` phức tạp & mã firmware thực tế | Không tự viết parser — dùng `kicad-cli sch export netlist` chính thức của KiCad làm chuẩn sự thật cho hierarchical nets; lập bộ golden test 5 board open-source thật + 3 repo STM32/ESP32/Zephyr | **CAD/Firmware Integration Engineer** | Cuối **Tuần 2** (golden tests pass 100%) |

---

## 6. Kế hoạch Thực thi 6 Tuần (Week-by-Week Milestones)

*Tất cả mốc thời gian là kế hoạch *(ước tính)* cho đội ngũ lean 2–4 người, đồng bộ trực tiếp với giai đoạn MVP Hackathon trong `architecture.md`.*

| Tuần | Mục tiêu trọng tâm | Sản phẩm bàn giao (Deliverables) | Cổng kiểm tra (Exit Gate) |
| :---: | :--- | :--- | :--- |
| **Tuần 1** | **Khởi tạo nền móng & Kiểm chứng thị trường song song** | Dựng repo modular monolith (Docker Compose: Postgres 16 + `pgvector`, MinIO, Redis, FastAPI, React); chạy SQL DDL Digital Thread; khởi động 10/20 cuộc phỏng vấn khách hàng; chốt 1 board KiCad + STM32/ESP32 + bộ PDF datasheet thật làm golden sample | DB schema + RLS chạy xanh; ≥ 10 ghi chú phỏng vấn; golden sample chốt xong |
| **Tuần 2** | **Ingestion CAD, Firmware & Golden Tests (Giải T3 & T4)** | Tích hợp `kicad-cli` / `kiutils` + BOM CSV adapter; tích hợp `tree-sitter-c` + `.ioc`/`.dts` parser; hoàn thành `NetlistContractReconciler` (Flow 1); chạy hoàn tất 10 phỏng vấn còn lại | Golden test parse đúng 100% nets/pins trên 3–5 board KiCad thật; tổng hợp insight 20 phỏng vấn |
| **Tuần 3** | **Zero-Hallucination PDF Pipeline & Citation Viewer (Giải T1)** | Pipeline Docling + PyMuPDF + VLM crop chọn lọc → lưu `provenance_spans` với bbox chuẩn hóa; dựng giao diện **split-pane PDF Highlighter** + hàng đợi Human Sign-off; kích hoạt dedup SHA-256 `PUBLIC_CATALOG` | Click bất kỳ `DatasheetFact` nào mở đúng trang & bbox PDF thật; `CitationBoundsVerifier` chặn thành công case giả thiếu nguồn |
| **Tuần 4** | **Deterministic Z3 Auditor & Concierge Review thật (Giải T2)** | Cài đặt 10–15 rule cốt lõi bằng `z3-solver` + `Pint` (voltage domain, I2C pull-up, pin-mux exclusivity, power sequencing, errata match); chạy **Thí nghiệm Concierge Review** trên 3–5 board KiCad thật | Báo cáo hoàn chỉnh Flow 2; tỷ lệ trích dẫn 100%; xác nhận precision trên board thật |
| **Tuần 5** | **Supply-Chain EOL Simulator & Auto Draft PR (Flow 3)** | Kết nối adapter DigiKey API (kèm cache fallback cho demo); xây `DropInImpactSimulator` (M4 → M3 → M2 → M1); tích hợp GitHub App mở Draft PR cập nhật cấu hình pin/addr/thanh ghi & BOM delta; gửi đề xuất Pilot LOI | End-to-end kịch bản EOL → Z3 Pass → BOM Delta → GitHub Draft PR chạy mượt không lỗi |
| **Tuần 6** | **Polish, Pre-Mortem Check, Live Demo & Pilot Kickoff** | Diễn tập kịch bản **Live Demo 3 phút** (> 5 lần bấm giờ); kiểm tra chéo danh sách Launch-Blocking Tigers (T1–T4); hoàn thiện landing/docs ngắn gọn & khởi động 1–2 pilot trả phí đầu tiên | Live demo ổn định 0 lỗi mạng/UI (có snapshot cache dự phòng minh bạch); ≥ 2 LOI hoặc cam kết pilot rõ ràng *(mục tiêu giả định)* |

---

## Phụ lục: Kiểm tra Tính Nhất quán Chiến lược (Strategy Coherence Check)

- **Vision ↔ Trade-offs:** Không làm layout/PCB editor hay ERP giúp giữ 100% nguồn lực vào vòng lặp xác minh & đồng bộ số trước tapeout.
- **Beachhead ↔ Tech Stack:** Chọn startup KiCad + STM32/ESP32/Zephyr khớp hoàn hảo với thế mạnh định dạng mở và `kicad-cli` / `tree-sitter` / Docker Compose trong 6 tuần.
- **Provenance Architecture ↔ Unit Economics:** Chia sẻ an toàn `PUBLIC_CATALOG` theo SHA-256 và dùng Z3 Solver 0-token vừa đảm bảo **Zero-Hallucination**, vừa bảo vệ **Gross Margin mục tiêu 78%–85% *(ước tính)*** khi scale.
- **Air-Gapped Path ↔ Macro 2025–2026:** Tách lớp `Domain` khỏi LLM/API đám mây ngay từ ngày đầu mở đường tự nhiên lên hợp đồng OEM/Quốc phòng ACV cao theo đúng làn sóng Physical AI & air-gapped economy.
