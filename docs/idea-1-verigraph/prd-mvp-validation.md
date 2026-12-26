# VeriGraph — Startup Canvas, PRD MVP Wedge, Kiểm chứng Thị trường & Pre-Mortem

> **Tài liệu:** Product Strategy, MVP PRD & Validation Plan (v1.0)
> **Khung phương pháp:** Startup Canvas (Paweł Huryn) · Evaluating Startup Ideas · Pre-Mortem Risk Analysis
> **Quy ước minh bạch:** Các số liệu thị trường/thực nghiệm năm 2025–2026 được gắn nhãn **Dữ liệu thực chứng** (không bịa số liệu mới). Mọi con số giá bán, chi phí, unit economics, mốc thời gian, SLA và mục tiêu chuyển đổi đều gắn nhãn rõ ràng là *(ước tính)* hoặc *(giả định)*.

---

## 0. Đánh giá "Why Now" & Tính Cấp bách (Problem Urgency)

**Dữ liệu thực chứng (2025–2026):**
- **Điểm uốn công nghệ (Inflection Point):** Khoảng **84%** lập trình viên dùng hoặc dự định dùng AI coding, **~50%** dùng hàng ngày (Stack Overflow/GitHub). Chi phí sinh code đã giảm về gần bằng 0.
- **Nỗi đau cháy nhà (Hair-on-Fire Pain):** Nút thắt đã dồn sang *Verification Debt* và *Comprehension Debt*:
  - PR tăng **+35% đến +57%**, PR AI lớn gấp **~2.5x**.
  - Thời gian review tăng **+49% đến +56%** (telemetry Faros AI/LinearB ở một số doanh nghiệp ghi nhận median review time tăng **>440%**, lâu gấp 5x).
  - Trong khi đó số ticket Jira hoàn tất thực tế chỉ tăng **~13%** — nghĩa là phần lớn tốc độ sinh code thêm ra bị "ngốn sạch" ở khâu kiểm chứng và sửa lỗi.
- **Chất lượng & rủi ro thực tế:** **17%–29%** commit AI sinh lỗi/code smell (arXiv/InfoQ) và **>22%** lỗi đó tồn tại vĩnh viễn trong production. **92%** lãnh đạo tin tưởng AI nhưng sự cố production liên quan đến AI tăng **81%**.
- **Quy mô thị trường:** Software Testing toàn cầu đạt **60.5–65.9 tỷ USD** (CAGR ~7.7%, GM Insights); AI Testing tools đạt **3.47–3.73 tỷ USD** (CAGR ~7.3%–7.6%); riêng phân khúc kiểm thử bảo mật/tự động hóa AI tăng trưởng **>27%/năm** (Mordor Intelligence).

*Kết luận đánh giá:* Đây không phải ý tưởng "làm nhanh hơn 10% việc đã có" (digitizing the past), mà là lớp **Verification OS** mới bắt buộc phải có khi code được sinh nhanh hơn khả năng con người đọc hiểu.

---

## 1. Startup Canvas (Paweł Huryn — 9 Phần Chiến lược + 2 Phần Mô hình Kinh doanh)

### Phần A: Chiến lược Sản phẩm (9 phần)

#### (1) Vision
Biến **kiểm chứng hành vi độc lập** thành nền tảng tự động của mọi thay đổi phần mềm — để đội ngũ kỹ thuật tin tưởng tốc độ của AI coding agents mà **không** đánh đổi độ tin cậy hệ thống hay đánh mất khả năng thấu hiểu kiến trúc.

#### (2) Market Segments (Định nghĩa theo JTBD & Ràng buộc)

| Phân khúc | Jobs to Be Done (JTBD) | Kết quả mong muốn (Desired Outcomes) | Ràng buộc đặc thù | Thứ tự tiếp cận |
| :--- | :--- | :--- | :--- | :--- |
| **A. Mid-Market B2B SaaS Engineering Teams (30–250 devs)** *(TS/Python, dùng Cursor/Copilot/Claude Code mạnh)* | "Khi đội dev của tôi ship hàng trăm PR hỗ trợ bởi AI mỗi tuần, tôi cần **chứng minh các bất biến nghiệp vụ và hợp đồng liên module không bị phá vỡ** mà không phải đọc từng dòng diff." | Giảm backlog PR review, chặn lỗi logic AI trước khi merge, giữ độ tin cậy cho khách hàng B2B trả tiền. | Không có đội Formal Methods riêng; ít chịu cài tool phức tạp; ngân sách DevTools rõ ràng (VP Eng/CTO duyệt). | **Phân khúc đầu tiên (Wedge)** |
| **B. Regulated / High-Reliability Enterprise Teams (250–2.000+ devs)** *(Fintech, HealthTech, Commerce)* | "Khi AI coding mở rộng toàn tổ chức, tôi cần bằng chứng kiểm toán rằng mọi PR đều vượt qua invariant bắt buộc và sự cố production không tái diễn." | Audit trail bất biến, giảm sự cố AI, kiểm soát rủi ro tuân thủ (SOC 2 / PCI), BYOC cô lập source code. | Chu kỳ mua hàng dài (SLG), đòi hỏi SSO/BYOC/ZDR và bảo mật nghiêm ngặt. | **Giai đoạn 2 (Expansion)** |
| **C. Independent / AI-Native Startup Teams (5–30 devs)** | "Khi cả team dùng AI để chạy tốc độ cao, tôi cần một lớp phanh an toàn tự động hiểu kiến trúc repo mà không phải viết test tay." | Cài 5 phút, thấy ngay giá trị trên PR đầu tiên, cảnh báo cực ít nhiễu. | Rất nhạy cảm về giá; chủ yếu đến qua kênh PLG miễn phí/tự phục vụ. | **Kênh phễu PLG & lan tỏa MCP** |

**Lý do chọn Phân khúc A đầu tiên:** (1) Đau rõ ràng và cấp bách nhất (đủ lớn để chịu áp lực Comprehension Debt và median review time kéo dài, nhưng chưa bị trói chặt bởi quy trình mua sắm 9–12 tháng của tập đoàn); (2) Tech stack phổ biến (TypeScript/Python) trùng khớp với hệ sinh thái `tree-sitter`/`Stryker`/`mutmut`/`fast-check`; (3) Sẵn sàng chi trả khi thấy bằng chứng trực tiếp trên repo thật.

#### (3) Relative Costs
**Chiến lược định vị:** **Differentiation / Unique Value** (không đua giá rẻ với công cụ lint/syntax review kiểu hàng hóa).
- **Chấp nhận chi phí cao hơn ở đâu:** Độ chính xác phân tích đồ thị AST, chạy kiểm chứng & mutation thực sự trong sandbox cô lập, và chất lượng giải thích counterexample.
- **Tối ưu chi phí cấu trúc ở đâu:** Thiết kế *deterministic-first* (chạy parser/mutation trước LLM), caching theo `ast_hash`, và model tiering để tránh đốt chi phí token vô tội vạ trên các diff tầm thường.

#### (4) Value Proposition

**Cho Phân khúc A (Mid-Market Engineering Leaders & Tech Leads):**
- **What before:** PR do AI tạo ra phình to gấp ~2.5x *(dữ liệu thực chứng)*; unit test do AI tự viết luôn xanh nhưng lọt lỗi logic; Tech Lead nghẹt thở trong review queue kéo dài và lo sợ sự cố production.
- **How:** VeriGraph duy trì một **Core Living System Graph** đồng bộ trực tiếp với code, kết hợp **Semantic Blast-Radius Map**, **Independent Behavioral & Mutation Proof Engine** (tách khỏi test AI tự chấm), và **Bi-directional MCP Bridge** cho Cursor/Claude Code.
- **What after:** Reviewer tập trung vào đúng 10% rủi ro thực sự thay vì đọc 100% diff; các PR nguy hiểm bị chặn bằng counterexample tái lập được; coding agent sửa đúng gốc rễ ngay trong IDE trước khi đẩy PR.
- **Alternatives (So sánh Value Curve — thang điểm định tính 1–5 dựa trên định vị sản phẩm hiện tại *giả định phân tích*):**

| Chiều giá trị | VeriGraph *(Mục tiêu)* | CodeRabbit / Greptile | Augment Cosmos | GitHub Spec Kit / AWS Kiro | Datadog / Sentry | Playwright / QA Wolf |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| Hiểu kiến trúc & Blast Radius sống | **5** | 2 | 4 | 3 | 3 | 1 |
| Kiểm chứng hành vi thực (pre-merge) | **5** | 1 | 1 | 2 | 1 | 4 |
| Chống AI self-grading (Mutation Proof) | **5** | 1 | 1 | 1 | 1 | 1 |
| Ràng buộc Spec/Invariant gắn runtime | **5** | 1 | 1 | 2 | 2 | 1 |
| Kết nối ngược sự cố thành Regression Invariant | **5** | 1 | 1 | 1 | 2 | 1 |
| Guardrail 2 chiều cho Agent qua MCP | **5** | 2 | 3 | 3 | 1 | 1 |
| Triển khai nhanh ít ma sát | **4** | **5** | 3 | 4 | 3 | 2 |

#### (5) Explicit Trade-offs (Những gì VeriGraph KIÊN QUYẾT KHÔNG làm)
1. **KHÔNG làm AI coding copilot / IDE sinh code thay Cursor hay Claude Code** — chúng tôi là lớp *kiểm chứng và bộ nhớ kiến trúc* bổ trợ, không đối đầu trực diện.
2. **KHÔNG thay thế nền tảng Observability (Datadog/Sentry/Grafana)** — chúng tôi *tiêu thụ* tín hiệu OTel/Sentry của họ và nối ngược về graph/invariant.
3. **KHÔNG làm bot comment văn phong, nitpick tên biến hay linting** — mỗi comment trên PR phải là bằng chứng hành vi/blast-radius có thể kiểm tra lại.
4. **KHÔNG tự động merge PR hay tự động sửa/xóa invariant đã duyệt** — con người giữ quyền phán quyết cuối cùng đối với quy tắc nghiệp vụ.
5. **KHÔNG hỗ trợ đa ngôn ngữ cũ (COBOL, legacy C++, Oracle PL/SQL) trong năm đầu** — tập trung tuyệt đối vào TypeScript và Python.
6. **KHÔNG xây dịch vụ QA viết tay kiểu agency (như QA Wolf)** — ưu tiên kết quả tự động hóa có thể nhân bản bằng phần mềm.
7. **KHÔNG chạy visual screenshot testing dễ vỡ ở MVP** — ưu tiên contract, invariant nghiệp vụ và mutation score trước.

#### (6) Key Metrics
- **North Star Metric:** **Weekly Verified Production Changes (`WVPC`)** — số lượng thay đổi/PR được merge thành công vào production mỗi tuần có đủ bằng chứng `VerificationArtifact` độc lập và *không* phát sinh hồi quy liên quan trong 14 ngày.
- **One Metric That Matters (OMTM — Quý 1):** **Actionable Proof Rate trên PR thật** — tỷ lệ % PR được phân tích phát hiện đúng rủi ro thực tế hoặc chứng minh an toàn mà đạt tỷ lệ chấp nhận/hữu ích của reviewer `>= 80%` *(mục tiêu giả định)* và tỷ lệ false-positive cảnh báo chặn merge `< 10%` *(mục tiêu giả định)*.
- **Chỉ số bảo vệ (Guardrail Metrics):** P95 thời gian trả verdict PR `< 120s` *(ước tính)*; chi phí LLM + sandbox trung bình/PR; tỷ lệ đội giữ lại sau 30 ngày (D30 team retention).

#### (7) Growth Strategy
- **Giai đoạn đầu (PLG Wedge):**
  - Mã nguồn mở (OSS) bản **VeriGraph MCP Server & AST Blast-Radius CLI** nhẹ chạy local → kéo developer dùng Cursor/Claude Code thử miễn phí trên repo cá nhân/team.
  - Gói Free GitHub App cho repo nhỏ/OSS (PR comment trực quan kèm Blast-Radius mini-map + Mutation Score).
- **Giai đoạn mở rộng (Product-Led Sales / SLG):**
  - Khi 1 tổ chức đạt ngưỡng repo/PR hoặc cần quản trị `DomainInvariant` cấp đội, chuyển sang Team/Enterprise plan qua VP Engineering/CTO.
  - **Kênh phân phối chính:** Nội dung kỹ thuật chuyên sâu (case study thực nghiệm "Bắt lỗi PR AI xanh giả tạo trên repo open-source nổi tiếng"), cộng đồng Cursor/Claude Code/MCP, GitHub Marketplace, và Design Partner referral từ CTO/Tech Lead.

#### (8) Capabilities (Build vs. Partner)

| Build (Năng lực lõi tạo lợi thế) | Partner / Tái sử dụng thư viện chuẩn |
| :--- | :--- |
| Lõi **Core Living System Graph** & thuật toán liên kết đa tầng (`Spec ↔ Code ↔ Proof ↔ Runtime`). | AST parsing (`tree-sitter`, `ts-morph`, `libcst`). |
| Cơ chế **Anti-Self-Grading Mutation & Invariant Orchestrator** (chống test xanh giả tạo). | Engine chạy mutation & formal math (`Stryker`, `mutmut`, `fast-check`, `Hypothesis`, `Z3`, `Schemathesis`). |
| **Bi-directional MCP Contract** & UX hiển thị Blast-Radius / Proof không gây nhiễu. | Sandbox microVM hạ tầng (`E2B` / Firecracker), lưu trữ cloud (`PostgreSQL`, `S3/R2`). |
| **Vòng lặp Incident-to-Invariant** biến drift thành bài kiểm thử vĩnh viễn. | Foundation models (Anthropic/OpenAI/Gemini qua LiteLLM), Observability ingestion (OTel/Sentry). |

#### (9) Can't/Won't Defensibility Test (Tại sao đối thủ khó hoặc không muốn sao chép?)
- **PR Review Bots (CodeRabbit, Greptile) *không muốn* sao chép nhanh:** Mô hình kinh tế và hạ tầng của họ tối ưu cho chi phí đọc text cực rẻ (~token diff) và comment tức thì; dựng hạ tầng sandbox cô lập, mutation testing, và nối OTel runtime làm thay đổi hẳn biên lợi nhuận, độ trễ và cấu trúc đội ngũ (*schlep* vận hành mà họ né tránh).
- **Observability Vendors (Datadog, Sentry) *khó* sao chép sâu:** Họ kiếm tiền theo dung lượng logs/traces/spans sau deploy, không có DNA về AST mutation testing, pre-merge IDE MCP workflow hay invariant studio.
- **Spec Tools (AWS Kiro, Spec Kit) *bị kẹt* ở đầu phễu:** Bị neo vào quy trình tạo code/spec của một hệ sinh thái riêng, thiếu vòng lặp bằng chứng runtime đa nền tảng.
- **Tích hợp chặt tạo rào cản (System Fit & Data Moat):** Mỗi sự cố biến thành `DomainInvariant` trong đồ thị riêng của khách hàng giúp VeriGraph càng dùng lâu càng chính xác — chi phí chuyển đổi tăng tự nhiên nhờ *trí nhớ tổ chức tích lũy*, không phải do khóa dữ liệu thô.

---

### Phần B: Mô hình Kinh doanh (2 phần)

#### (10) Cost Structure *(tất cả con số là ước tính/giả định)*

| Hạng mục | Giai đoạn MVP / Hackathon *(0–6 tháng, ước tính)* | Giai đoạn Scale *(10M+ USD ARR, giả định)* | Đặc tính chi phí |
| :--- | :--- | :--- | :--- |
| LLM Inference (Tiered + Cached) | 500–2.500 USD/tháng *(ước tính cho demo + 5–10 pilot)* | ~6%–10% doanh thu *(giả định sau caching)* | Biến đổi theo PR/số invariant |
| Sandbox Compute (Docker → Firecracker/E2B) | 300–1.500 USD/tháng *(ước tính)* | ~8%–12% doanh thu *(giả định)* | Biến đổi theo phút chạy mutation/sim |
| Database / Storage / Observability | 200–800 USD/tháng *(ước tính)* | ~3%–5% doanh thu *(giả định)* | Bán cố định, scale theo repo/nodes |
| Nhân sự Engineering, Security & GTM | Team sáng lập tinh gọn (3–5 người) | ~50%–60% doanh thu *(giả định SaaS tăng trưởng)* | Cố định theo lộ trình headcount |
| Pháp lý, SOC 2 Type II, Cloud Sec | 0–1.000 USD/tháng *(MVP)* | ~1%–2% doanh thu *(giả định)* | Cố định hàng năm |

*Biên lợi nhuận gộp mục tiêu (Gross Margin) *(giả định)*:* **~72%–78%** ở quy mô ổn định (thấp hơn pure-SaaS do có compute sandbox & LLM, nhưng được bảo vệ bởi deterministic-first caching và định giá usage hybrid).

#### (11) Revenue Streams & Unit Economics hướng tới 100 triệu USD ARR *(ước tính/giả định)*

**Mô hình giá đề xuất (Hybrid: Platform/Seat + Verified Compute Usage) *(giả định để kiểm chứng trong 2 tuần)*:**
- **Free / OSS:** 0 USD — repo public + giới hạn PR/tháng cho repo private nhỏ, MCP local miễn phí.
- **Team Pro:** **49 USD/active contributor/tháng** *(giả định)* (bao gồm quota `500` phút sandbox/tháng + MCP + Blast-Radius + Mutation Proof trên PR; vượt quota tính theo gói compute **0.08 USD/phút sandbox** *(giả định)*).
- **Business (Growth Mid-Market):** **2.500–4.500 USD/tháng/tổ chức** *(giả định)* (từ 25–150 devs, đầy đủ M1–M5, Sentry/OTel loop, SSO cơ bản, SLA nội bộ).
- **Enterprise / BYOC:** **120.000–250.000 USD/năm** *(giả định)* (không giới hạn repo/team theo tier, BYOC Runner Plane, ZDR, SAML/SCIM, audit export, hỗ trợ chuyên biệt).

**Phép toán Bottom-Up hướng tới 100 triệu USD ARR *(kịch bản giả định)*:**

| Phân khúc khách hàng | Số lượng khách hàng trả tiền *(giả định)* | ACV bình quân / năm *(giả định)* | Đóng góp ARR *(ước tính)* |
| :--- | :---: | :---: | :---: |
| Team Pro (PLG Self-serve) | 1.500 teams | ~12.000 USD (~20 devs) | **18.0 triệu USD** |
| Business (Mid-Market SaaS) | 800 công ty | ~40.000 USD | **32.0 triệu USD** |
| Enterprise / BYOC | 280 doanh nghiệp | ~180.000 USD | **50.4 triệu USD** |
| **Tổng cộng** | **2.580 khách hàng** | — | **100.4 triệu USD ARR** |

*Kiểm tra tính khả thi thị trường:* Với thị trường Software Testing **60.5–65.9 tỷ USD** và công cụ AI Testing **3.47–3.73 tỷ USD** *(dữ liệu thực chứng)*, **100 triệu USD ARR** chỉ chiếm khoảng **~2.7%–2.9%** thị phần AI Testing hiện hữu (và ~0.15% tổng thị trường Software Testing) — hoàn toàn có khả năng mở rộng venture-scale nếu giải được đúng bài toán Verification Debt.

*Chỉ số mục tiêu *(giả định)*:* Net Dollar Retention (NDR) `>= 120%` (mở rộng theo số repo & bật thêm M4/M5), CAC Payback `< 14 tháng` cho Business và `< 6 tháng` cho PLG Pro.

*Bất định lớn nhất về doanh thu cần kiểm chứng ngay:* Khách hàng muốn trả **theo seat**, **theo repo**, hay **theo PR đã kiểm chứng**? Và họ có sẵn sàng bỏ tiền mới hay đòi lấy từ ngân sách QA/Security hiện có?

---

## 2. PRD cho MVP Wedge (4–6 Tuần & Hackathon-Ready)

### 2.1 Định nghĩa Wedge Sắc gọn
Để tránh bẫy dàn trải 5 module cùng lúc, bản MVP chỉ khóa chặt **1 mũi nhọn tạo khác biệt không thể chối từ**:
> **Module 2 (Living Architecture & Blast-Radius Map) + Module 3 (Independent Behavioral & Mutation Proof Engine) + MCP Bridge** cho repository **GitHub viết bằng TypeScript hoặc Python**.

### 2.2 Scope In vs. Explicit Scope Out

| **Scope In (Bắt buộc có trong MVP 6 tuần)** | **Explicit Scope Out (Hoãn sang Giai đoạn 2/3)** |
| :--- | :--- |
| Kết nối GitHub App / repo TS hoặc Python, parse AST (`tree-sitter`, `ts-morph`/`libcst`). | Hỗ trợ Java, Go, Rust, C#, GitLab/Bitbucket. |
| Sinh **Core Living System Graph** trong PostgreSQL (`pgvector` + JSONB + `domain_events`). | Graph engine riêng (Neo4j/Apache AGE) hoặc multi-region deployment. |
| Tự trích xuất bản nháp `DomainInvariant` cơ bản từ OpenAPI/Zod/Pydantic + docstrings/README/spec markdown *(người dùng duyệt nhanh)*. | **M1** Multiplayer CRDT Canvas đầy đủ (chỉ có UI review/approve invariant dạng danh sách đơn giản). |
| Phân tích **Semantic Blast-Radius** theo từng PR (trực quan hóa subgraph bằng React Flow + ELK.js). | **M4** Full Production Traffic Replay & Multi-service Shadow Env. |
| Chạy **Independent Behavioral Proof** (`fast-check`/`Hypothesis` + contract checks) và **Mutation Score** (`Stryker`/`mutmut`) trong Docker sandbox cô lập (`--network=none`). | **M5** Full OpenTelemetry streaming drift detection & PagerDuty orchestration (chỉ ghi chú kiến trúc mở rộng + hook giả lập demo). |
| **Bi-directional MCP Server** (stdio/HTTP) với 4 tools cốt lõi: `query_architecture`, `get_invariants`, `analyze_blast_radius`, `verify_behavior`. | BYOC Air-Gapped Runner, SAML/SCIM, SOC 2 portal. |
| PR Check & Comment trên GitHub kèm Proof Report, Mutation Score và Counterexample tái lập được. | Tự động push commit sửa code hộ dev (auto-remediation loop hoàn chỉnh). |

### 2.3 Ba Core User Flows Chi tiết

#### Flow 1: Repo Onboarding & Living Graph Bootstrapping
1. **Trigger:** Tech Lead dán URL GitHub repo (TypeScript hoặc Python) hoặc cài GitHub App và chọn repo mục tiêu.
2. **System Processing:**
   - Pull commit mặc định → chạy `tree-sitter` + `ts-morph`/`libcst` trích xuất `CodeEntity`, `ApiContract`, `DataSchema`, cạnh `CALLS`/`READS_WRITES`/`EXPOSES`.
   - Đọc schema validation (Zod/Pydantic/OpenAPI) & file spec/ADR nếu có → LLM Tier 1/2 đề xuất tối đa 10–15 `DomainInvariant` rủi ro cao nhất ở trạng thái `proposed`.
   - Lưu toàn bộ vào PostgreSQL kèm `domain_events`.
3. **UI / Output:** Web Studio hiển thị bản đồ kiến trúc tương tác (các cụm module + hotspot phụ thuộc) và danh sách Invariants đề xuất với nút **Approve / Edit / Dismiss** (1-click).
4. **Success Criteria *(ước tính)*:** Repo cỡ nhỏ–vừa (`<= 50.000` LOC) index xong trong **`< 90s`**, bản đồ hiển thị không chồng chéo và `>= 70%` invariant đề xuất được Tech Lead đánh giá "có ý nghĩa".

#### Flow 2: PR Semantic Blast-Radius & Independent Mutation Proof
1. **Trigger:** Developer (hoặc AI coding agent) mở PR mới / cập nhật commit trên GitHub.
2. **System Processing:**
   - Module 2 tính AST diff → chạy Recursive CTE truy vết cạnh `CALLS`/`READS_WRITES`/`CONSTRAINS` để xác định `Blast Radius` & danh sách `DomainInvariant` bị ảnh hưởng.
   - Module 3 chỉ chạy kiểm chứng độc lập trên **các node bị ảnh hưởng**: sinh/chạy property-based test (`fast-check`/`Hypothesis`), chạy mutation (`Stryker`/`mutmut`) trong ephemeral Docker sandbox (`--network=none`).
   - So sánh *AI-authored unit test result* (nếu có) với *Independent Mutation Score*: nếu unit test xanh nhưng mutation score thấp hoặc có counterexample phá invariant → đánh dấu `FAIL` / `INSUFFICIENT_PROOF`.
3. **UI / Output:** GitHub Check status + PR Comment ngắn gọn (3 khối: *Blast Radius tóm tắt*, *Invariant Proof Table*, *Surviving Mutants & Counterexample tái lập*), kèm link sâu tới subgraph tương tác trong Web Studio.
4. **Success Criteria *(ước tính)*:** Tổng thời gian từ webhook đến PR comment `< 120s` (p90); tái lập chính xác cùng kết quả khi re-run (`deterministic hash`); comment ngắn dưới 1 màn hình, zero nitpick văn phong.

#### Flow 3: Pre-Edit MCP Guardrail trong Cursor / Claude Code
1. **Trigger:** Lập trình viên ra lệnh cho Cursor hoặc Claude Code sửa một file/module nhạy cảm (ví dụ `billing/refund.ts`).
2. **System Processing:** Coding agent gọi MCP tools `verigraph_get_invariants` và `verigraph_analyze_blast_radius` trước khi ghi file. VeriGraph truy vấn Core Graph và trả về các bất biến đã duyệt, các caller/API contracts phụ thuộc, và ràng buộc cấm vi phạm.
3. **UI / Output:** Coding agent điều chỉnh thiết kế ngay trong IDE; sau khi sửa, gọi `verigraph_verify_behavior` để xác nhận pass trước khi mở PR.
4. **Success Criteria *(ước tính)*:** MCP tool đọc (`get_invariants`, `query_architecture`) phản hồi `< 500ms` (p95); agent tuân thủ được các invariant trả về trong kịch bản demo thực tế.

### 2.4 Yêu cầu Chức năng (FR) & Phi chức năng (NFR)

| ID | Ưu tiên | Yêu cầu Chức năng (FR) | Tiêu chí Chấp nhận |
| :--- | :---: | :--- | :--- |
| FR-01 | P0 | Index repo GitHub TypeScript/Python vào `graph_nodes`/`graph_edges`. | Hỗ trợ monorepo nhỏ/vừa; idempotent khi re-index cùng commit SHA. |
| FR-02 | P0 | Ghi mọi thay đổi quan trọng vào `domain_events` bất biến. | Trigger PostgreSQL chặn thành công mọi lệnh `UPDATE`/`DELETE`. |
| FR-03 | P0 | Tự trích xuất bản nháp `DomainInvariant` từ code/schemas/spec. | Gắn nhãn `status='proposed'`, có `provenance` rõ ràng; hỗ trợ Approve/Dismiss. |
| FR-04 | P0 | Tính `Semantic Blast Radius` (1–3 hops) cho mọi PR diff. | Trả danh sách `CodeEntity`, `ApiContract`, `DataSchema`, `DomainInvariant` bị tác động + `riskLevel`. |
| FR-05 | P0 | Chạy Property-Based & Contract Proof tách biệt khỏi test có sẵn trong PR. | Phát hiện counterexample tối giản và lưu `evidence_hash`. |
| FR-06 | P0 | Chạy Mutation Testing (`Stryker` / `mutmut`) giới hạn trên file/hàm bị đổi. | Báo `mutationScore`, số mutant killed/survived và ít nhất 1 mẫu mutant sống sót. |
| FR-07 | P0 | Cung cấp Bi-directional MCP Server (stdio & Streamable HTTP). | Kết nối thành công với Cursor và/hoặc Claude Code; agent không thể tự approve/xóa invariant. |
| FR-08 | P0 | Đăng GitHub PR Comment & Check Status gọn nhẹ, có link deep-dive. | Không spam lặp comment; cập nhật cùng 1 comment khi push commit mới. |
| FR-09 | P1 | Giao diện Web Studio hiển thị đồ thị Blast-Radius (React Flow + ELK.js). | Highlight rõ node đổi trực tiếp, node ảnh hưởng gián tiếp, và invariant bị vi phạm. |
| FR-10 | P1 | Redaction secret cơ bản trước khi gửi snippet cho LLM. | Không làm rò rỉ mẫu API key/token chuẩn (AWS/GitHub/OpenAI regex + gitleaks rules). |

| ID | Hạng mục | Yêu cầu Phi chức năng (NFR) *(mục tiêu ước tính/giả định)* |
| :--- | :--- | :--- |
| NFR-01 | Độ trễ | MCP read queries p95 `< 500ms`; PR blast-radius (chưa tính mutation) p95 `< 10s`; full PR proof p90 `< 120s` trên diff `< 500 LOC`. |
| NFR-02 | Độ chính xác | Tỷ lệ cảnh báo false-positive nghiêm trọng (chặn merge nhầm) `< 10%` trên tập benchmark PR pilot. |
| NFR-03 | Bảo mật Sandbox | 100% lệnh chạy code PR diễn ra trong container `--network=none`, read-only rootfs, giới hạn `2 vCPU / 4 GB RAM / 120s timeout`. |
| NFR-04 | Tính tái lập | Lưu đầy đủ `commit_sha`, `sandbox_image_digest`, `ast_hash`, `evidence_hash` để audit và chạy lại cùng seed. |
| NFR-05 | Cô lập Tenant | RLS bật trên toàn bộ bảng dữ liệu; 0 lỗi cross-tenant trong bộ kiểm thử tích hợp. |
| NFR-06 | Kiểm soát Chi phí | Trần token/PR cấu hình được; caching theo `ast_hash`; chi phí AI trung bình mục tiêu `<= 0.25 USD/PR` *(ước tính cần đo thật)*. |
| NFR-07 | Khả năng demo local | Toàn bộ MVP khởi động được trên 1 máy laptop/server qua `docker compose up` với dữ liệu seed sẵn phòng sự cố mạng. |

### 2.5 Kịch bản Live Demo 3 Phút (Hiệu ứng "Wow" Rõ Ràng)

| Mốc thời gian | Diễn biến trên màn hình | Thông điệp chốt (Voiceover) |
| :---: | :--- | :--- |
| **0:00 – 0:25** | Mở 1 PR có thật trên repo mẫu `acme-billing` (TypeScript): AI vừa tạo PR thêm tính năng *partial refund*. Tất cả **12/12 GitHub CI unit tests (do AI tự viết) đang XANH**. | *"Hôm nay viết code gần như miễn phí, nhưng AI thường tự viết test nhại theo code mình sinh — tất cả đều xanh, và 17%–29% commit AI vẫn lọt lỗi."* |
| **0:25 – 1:10** | Mở tab **VeriGraph PR Check & Web Studio**: hiện sơ đồ **Blast-Radius** đỏ rực kéo từ `refund.ts` → `ledgerBalance` → `webhookRetry`. Điểm **Mutation Score = 54%** (cảnh báo `INSUFFICIENT_PROOF`). Phóng to **1 counterexample** cụ thể: hoàn tiền 2 lần song song (`partial refund` 60 USD + 60 USD trên đơn 100 USD) phá vỡ invariant `INV-BILL-04`. | *"Thay vì đọc diff như bot review thường, VeriGraph không tin test xanh đó. Nó chạy mutation & property test độc lập trong sandbox và chỉ đúng đầu vào làm vỡ bất biến kinh doanh."* |
| **1:10 – 1:55** | Chuyển sang **Cursor / Claude Code** có kết nối **VeriGraph MCP**: kỹ sư bảo agent sửa lỗi. Agent tự gọi `verigraph_explain_proof_failure` & `verigraph_get_invariants`, đọc ràng buộc gốc, sửa đúng khóa idempotency & điều kiện cộng dồn (không được phép tắt invariant). | *"Đồ thị sống không chỉ để chặn PR — nó nối 2 chiều vào Cursor qua MCP để coding agent sửa đúng gốc rễ và không dám nới lỏng quy tắc."* |
| **1:55 – 2:35** | Agent push commit mới → VeriGraph chỉ mutate lại đúng 2 hàm bị chạm → **Mutation Score vọt từ 54% → 92%**, Counterexample biến mất, Check chuyển **VERIFIED PASS**. | *"Nhờ Blast-Radius, lần kiểm chứng lại chỉ mất vài giây thay vì chạy cả bộ test chậm chạp."* |
| **2:35 – 3:00** | Đóng khung bằng tầm nhìn **5-module flywheel** (hiện thêm preview bản nháp `Regression Invariant` sinh ra từ 1 webhook lỗi Sentry mẫu). | *"Hôm nay là wedge M2+M3+MCP. Về dài hạn, mỗi sự cố production tự biến thành invariant mới trong cùng một đồ thị — biến nợ kiểm chứng thành miễn dịch vĩnh viễn."* |

---

## 3. Kế hoạch Kiểm chứng Thị trường (2-Week Validation Experiments)

Áp dụng nguyên tắc *Evaluating Startup Ideas*: **kiểm chứng nhu cầu và độ đau thực tế trước khi mở rộng code**, tìm kiếm tín hiệu phân cực rõ rệt (*yêu thích / ghét bỏ / thờ ơ*), tránh bẫy khen lịch sự (*polite interest*).

### 3.1 Ba Giả định Sống còn (Riskiest Assumptions) & Thí nghiệm Chi phí Thấp

| # | Giả định sống còn | Thí nghiệm chi phí thấp (Tuần 1–2) | Chi phí *(ước tính)* | Ngưỡng **PASS** | Ngưỡng **FAIL / PIVOT** |
| :---: | :--- | :--- | :---: | :--- | :--- |
| **A1** | Các đội Mid-Market (30–250 devs) coi **Verification Debt / test AI xanh giả tạo** là nỗi đau đủ cấp bách để dành thời gian và ngân sách mua công cụ mới (không chỉ dùng CodeRabbit/Copilot sẵn có). | **20 cuộc phỏng vấn hành vi** không dẫn dụ (xem kịch bản mục 3.3) với CTO / VP Eng / Staff Engineer tại công ty TS/Python dùng AI coding. | 0–300 USD *(thời gian + quà cảm ơn nhỏ)* | `>= 12/20` kể được ≥1 sự cố/review bottleneck cụ thể trong 30 ngày gần nhất; `>= 6/20` đang tìm giải pháp hoặc sẵn sàng cho audit repo thật ngay. | `< 6/20` thấy đây là vấn đề thực sự (đa số coi là "hay đấy nhưng chưa gấp"). |
| **A2** | Một báo cáo **Blast-Radius + Independent Mutation/Invariant Audit** trên chính repo của khách hàng tạo ra "khoảnh khắc wow" thực sự (bắt được lỗ hổng mà PR review/test hiện tại bỏ sót). | **Concierge / Manual Audit** trên **5 repo thật** (NDA ngắn gọn, lấy 5–10 PR AI gần nhất của họ): chạy bán thủ công script `tree-sitter` + `Stryker`/`mutmut` + phỏng vấn kỹ sư để viết báo cáo HTML/Markdown. | 200–500 USD *(LLM + sandbox compute)* | Bắt được **`>= 1` lỗ hổng/mutant nghiêm trọng thật** trên `>= 3/5` repo **VÀ** `>= 3/5` nhóm muốn gắn GitHub App tự động chạy tiếp 30 ngày. | Chỉ bắt được lỗi vặt/stylistic hoặc `< 2/5` thấy báo cáo hữu ích so với CodeRabbit. |
| **A3** | Đội dev & lãnh đạo sẵn sàng trả **mức giá mục tiêu (2.500–4.500 USD/tháng cho Team 25–150 devs hoặc 49 USD/seat)** mà không đòi chạy miễn phí mãi mãi. | **LOI / Pilot Commitment Test** cuối buổi trình bày kết quả Concierge Audit: đưa rõ trang giá minh bạch và hỏi thẳng cam kết pilot trả phí hoặc LOI khi MVP sẵn sàng. | 0 USD | `>= 2/5` đối tác Concierge ký **LOI pilot có điều khoản giá** (hoặc chuyển sang paid design partner giảm giá có thời hạn). | `0/5` chấp nhận thảo luận ngân sách / tất cả chỉ muốn miễn phí. |

### 3.2 Kịch bản 20 Cuộc Phỏng vấn Không Dẫn Dụ (30 phút — Phong cách *The Mom Test*)

*Quy tắc vàng:* **Tuyệt đối KHÔNG nhắc tên hay pitch VeriGraph trong 20 phút đầu.** Chỉ hỏi về hành vi quá khứ thực tế.

1. **Mở đầu & Bối cảnh (5 phút):**
   - *"Hiện đội bạn có bao nhiêu lập trình viên và stack chính là gì? Mọi người đang dùng công cụ AI coding nào trong công việc hàng ngày?"*
2. **Đào sâu Nỗi đau thực tế trong 30 ngày qua (10 phút):**
   - *"Hãy kể cho tôi về **PR do AI hỗ trợ gần nhất** khiến team tốn nhiều thời gian review nhất hoặc gây lỗi sau khi merge. Chuyện gì cụ thể đã xảy ra?"*
   - *"Lần gần nhất một PR **có unit test xanh 100%** nhưng vẫn lọt lỗi logic lên staging/production là khi nào? Bằng cách nào team phát hiện ra?"*
   - *"Hôm nay team bạn xử lý lượng PR tăng lên bằng cách nào? (Tuyển thêm reviewer, đặt giới hạn, dùng bot, hay chấp nhận merge nhanh rồi sửa sau?)"*
3. **Đánh giá Giải pháp hiện tại & Ngân sách (5 phút):**
   - *"Bạn đã từng trả tiền hoặc thử nghiệm công cụ nào cho bài toán này chưa (ví dụ CodeRabbit, Greptile, QA Wolf, AWS Kiro)? Điều gì khiến bạn giữ lại hoặc bỏ?"*
   - *"Ai là người ký ngân sách cho những công cụ tương tự, và thường mất bao lâu để duyệt?"*
4. **Kiểm tra Phản ứng Phân cực (10 phút cuối — chỉ sau khi đã nghe đủ):**
   - Trình bày ngắn 1 trang mockup hoặc ví dụ PR report thật (Blast-Radius + Mutation Score + Counterexample).
   - Hỏi thẳng: *"Nếu ngày mai thứ này cắm vào 1 repo của bạn, bạn **ghét** điều gì nhất hoặc thấy điều gì sẽ khiến team lập tức tắt đi?"*
   - Câu hỏi chốt hành động (không hỏi "bạn có thích không"): *"Bạn có sẵn sàng chọn 1 repo không quá nhạy cảm hoặc 5 PR cũ đã merge để chúng tôi chạy kiểm toán độc lập miễn phí trong 48 giờ tới không?"*

### 3.3 Ma trận Quyết định Cuối Tuần 2
- **PERSEVERE (Đi tiếp đúng wedge):** Đạt ngưỡng PASS ở A1 + A2 + (có tín hiệu A3) → dồn lực hoàn thiện MVP 6 tuần.
- **NARROW (Thu hẹp thị trường/ngôn ngữ):** A1 đạt nhưng chỉ nóng ở một nhóm ngách (ví dụ *team Fintech dùng TypeScript/Node*) → khóa chặt thông điệp và template invariant cho ngách đó.
- **PIVOT (Đổi wedge):** Nếu khách hàng không bận tâm mutation score mà chỉ khao khát *MCP Architectural Guardrail* hoặc *Incident-to-Invariant* → đổi ưu tiên build module trước khi viết sâu engine mutation.

---

## 4. Phân tích Rủi ro Pre-Mortem

> **Giả định tưởng tượng:** *"Hôm nay là 14 ngày sau khi VeriGraph ra mắt rộng rãi — và sản phẩm đã thất bại thảm hại: khách hàng gỡ GitHub App sau tuần đầu, doanh thu trượt xa mục tiêu, cộng đồng chê ồn ào. Chuyện gì đã thực sự giết chết VeriGraph?"*

### 4.1 Tigers (Rủi ro Thực tế Cần Hành động)

| Mã | Rủi ro (Tiger) | Mức độ khẩn cấp | Phân tích nguyên nhân & Hướng giảm thiểu |
| :---: | :--- | :---: | :--- |
| **T1** | **Alert Fatigue & False Positives:** PR comment báo sai hoặc chặn merge nhầm 3 lần liên tiếp → Tech Lead gỡ App ngay lập tức. | **`Launch-Blocking`** | Mặc định chế độ **advisory/warn** ở tuần đầu onboarding; chỉ bật `block` cho invariant đã được con người duyệt (`approved`) và có counterexample tái lập được; đo tỷ lệ dismiss từng comment. |
| **T2** | **Độ trễ Sandbox & Mutation quá chậm:** Repo lớn chạy `Stryker`/`mutmut` mất 8–15 phút trên mỗi PR → developer chán nản, tắt check. | **`Launch-Blocking`** | Chỉ chạy mutation **cục bộ trên tập hàm/line thuộc AST diff & Blast Radius** của M2; cache mutant theo `ast_hash`; áp timeout cứng `120s` *(ước tính)* và trả kết quả từng phần (Blast Radius trước `<10s`, Mutation sau). |
| **T3** | **Ma sát bảo mật & Niềm tin cấp quyền Repo:** VP Eng từ chối cho startup mới đọc source code hoặc chạy code PR trên cloud lạ. | **`Launch-Blocking`** | Tích hợp GitHub App least-privilege (`contents:read` + ephemeral token), công bố rõ **ZDR + secret redaction**, hỗ trợ chạy chế độ **local CLI / self-hosted Docker Compose** ngay trong pilot và có lộ trình BYOC. |
| **T4** | **Chi phí LLM/Compute nổ tung khi gặp PR khổng lồ:** AI agent đẩy 1 PR refactor 5.000 dòng làm cháy ngân sách token và sandbox. | **`Launch-Blocking`** | Triển khai deterministic-first funnel, trần token/phút cứng trên mỗi PR & repo, bỏ qua generated files/lockfiles, và tự hạ về chế độ Blast-Radius-only khi diff vượt ngưỡng. |
| **T5** | **Chất lượng Invariant trích xuất tự động quá yếu:** Bản nháp `DomainInvariant` chung chung, vô nghĩa kiểu "hàm không được ném lỗi bất ngờ". | **`Fast-Follow`** | Ràng buộc trích xuất từ nguồn cấu trúc cao trước (Zod, Pydantic, OpenAPI, DB constraints, spec/ADR) và yêu cầu 1-click duyệt từ Tech Lead; không ép LLM "bịa" invariant khi thiếu ngữ cảnh. |
| **T6** | **Đối thủ lớn (GitHub Copilot, CodeRabbit, Cursor) gom tính năng review tĩnh + sandbox cơ bản:** Làm mờ sự khác biệt trên bề mặt. | **`Fast-Follow`** | Đẩy mạnh khác biệt sâu mà point-tool khó bắt chước: **anti-self-grading mutation proof + living graph bền vững + vòng lặp sự cố production (M5)**; mở rộng MCP chuẩn mở thay vì bị khóa trong 1 IDE. |
| **T7** | **Coding Agent cố tình "lách luật" qua MCP:** Agent tự sửa test hoặc đề xuất invariant yếu để cho qua verify. | **`Fast-Follow`** | Khóa cứng phân quyền RBAC trên MCP (cấm agent approve/xóa invariant `approved`), ghi toàn bộ thao tác vào `domain_events` bất biến. |
| **T8** | **Khó giữ chân sau khi hết "hiệu ứng mới lạ":** Khách hàng ấn tượng ở tuần 1 nhưng tuần 4 quên mất Web Studio. | **`Track`** | Gắn giá trị vào đúng luồng sẵn có (GitHub PR check & Cursor MCP) thay vì buộc user mở tab dashboard mới mỗi ngày. |

### 4.2 Paper Tigers (Lo ngại Bị Phóng Đại — Không Đầu Tư Lãng Phí Lúc Này)
- **"Chưa có UI/UX hào nhoáng như Figma/Linear nên kỹ sư sẽ chê":** Nhắm tới Tech Lead/VP Eng; họ trả tiền cho *counterexample thật* và *PR comment sạch* chứ không phải animation cầu kỳ. Chỉ cần sơ đồ React Flow rõ ràng và không chồng chéo.
- **"Phải hỗ trợ cả 10 ngôn ngữ (Java, Go, Rust, C#, Ruby...) mới bán được":** Thị trường TypeScript + Python đủ lớn để đạt nhiều triệu USD ARR đầu tiên; ôm nhiều ngôn ngữ sớm sẽ kéo sập chất lượng AST & mutation.
- **"Cần xây ngay cụm Neo4j + Kubernetes multi-region trước khi có 10 khách hàng":** Ở quy mô MVP, PostgreSQL (`pgvector` + JSONB + Recursive CTE) và Docker Compose đủ nhanh, rẻ hơn và giữ ACID toàn vẹn.

### 4.3 Elephants (Nỗi Lo Chưa Nói Thẳng — Cần Kiểm Chứng Kín Đáo)
- **E1: Liệu đội ngũ kỹ sư có thực sự *muốn* biết code AI của mình có bug không?** Đôi khi KPI lãnh đạo thúc đẩy *tốc độ merge* hơn *chất lượng*, khiến developer thấy công cụ chặn PR là "kẻ cản trở". *Cách kiểm chứng:* Hỏi ẩn danh nhóm IC/Senior dev (tách khỏi quản lý) trong 20 cuộc phỏng vấn và theo dõi tỷ lệ override/bypass ở pilot.
- **E2: Ranh giới ngân sách mờ nhạt (QA vs DevEx vs Security):** Không rõ ai là chủ ngân sách thực sự khi mua Verification OS. *Cách kiểm chứng:* Hỏi thẳng trong 20 cuộc phỏng vấn xem khoản chi gần nhất cho CodeRabbit/Datadog/QA Wolf trích từ cost center nào.
- **E3: Khoảng cách giữa "Mutation Score cao" và "Lỗi kinh doanh thực":** Một hàm có mutation score 95% vẫn có thể hiện thực hóa *sai spec*. *Cách kiểm chứng:* Trên 5 repo Concierge Audit, đo tỷ lệ bug thật do mutation phát hiện vs do `DomainInvariant` từ spec phát hiện để tinh chỉnh trọng số giữa M1 và M3.

### 4.4 Bảng Action Plan cho mọi `Launch-Blocking` Tiger

| Mã | Rủi ro (`Launch-Blocking`) | Biện pháp giảm thiểu cụ thể | Chủ sở hữu (Vai trò) | Mốc hoàn thành | Tiêu chí xác minh |
| :---: | :--- | :--- | :--- | :--- | :--- |
| **T1** | Alert Fatigue & False Positives | Triển khai mode `warn` mặc định; chỉ bật `block` với `approved` invariant + counterexample tái lập được; thêm nút feedback `Helpful / False Positive` ngay trong PR comment. | Product Lead + Verification Engineer | Cuối **Tuần 4** | `< 10%` false-positive *(mục tiêu giả định)* trên bộ PR test benchmark. |
| **T2** | Độ trễ Sandbox & Mutation chậm | Giới hạn phạm vi mutation chỉ trên node thuộc AST diff/blast-radius; caching theo `ast_hash`; trả PR comment 2 pha (Blast Radius `<10s`, Proof `<120s`). | Backend / Infra Engineer | Cuối **Tuần 4** | P90 thời gian chạy PR `<= 500 LOC` dưới `120s` *(ước tính)*. |
| **T3** | Ma sát bảo mật & Niềm tin cấp quyền | GitHub App tối thiểu quyền, secret scrubber (`gitleaks` rules), `--network=none` sandbox, chế độ demo/pilot self-hosted Docker Compose + tài liệu Security 1-pager. | Security / Infra Lead | Cuối **Tuần 3** | Vượt qua bộ test egress block & 0 leak secret trong unit test redaction. |
| **T4** | Chi phí LLM/Compute nổ tung | Bỏ qua lockfile/generated code, đặt hard cap token & wall-clock mỗi PR/tenant, định tuyến Tier 0→1→2 và graceful degrade sang deterministic-only. | Backend Engineer | Cuối **Tuần 5** | Chi phí thực đo thử trên 20 PR thật trung bình `<= 0.25 USD/PR` *(mục tiêu ước tính)*. |

---

## 5. Kế hoạch Thực thi 6 Tuần (Week-by-Week Milestones)

Lộ trình kết hợp song song **Track Kỹ thuật (MVP Wedge)** và **Track Kiểm chứng Thị trường**, tránh xây mù trong phòng kín.

| Tuần | Track Kỹ thuật (Build MVP Wedge) | Track Kiểm chứng Thị trường (Validation) | Cột mốc / Exit Gate cuối tuần *(ước tính)* |
| :---: | :--- | :--- | :--- |
| **Tuần 1** | Khởi tạo monorepo MVP + Docker Compose; triển khai PostgreSQL DDL (`graph_nodes`, `graph_edges`, `domain_events` append-only + RLS); dựng AST indexer cơ bản cho TypeScript (`tree-sitter` + `ts-morph`). | Lập danh sách 40 mục tiêu Mid-Market TS/Python; hoàn thành **10 cuộc phỏng vấn đầu tiên** không dẫn dụ; chốt mẫu báo cáo Concierge Audit. | Schema đồ thị chạy pass migration + test immutability; 10 biên bản phỏng vấn thô. |
| **Tuần 2** | Hoàn thiện AST indexer Python (`libcst`); thuật toán **Blast-Radius** (Recursive CTE 1–3 hops); bộ trích xuất bản nháp `DomainInvariant` (Zod/Pydantic/OpenAPI) + **secret redaction**. | Hoàn thành đủ **20 cuộc phỏng vấn**; chạy **Concierge Audit** cho **2 repo đầu tiên** (bằng script nội bộ + phân tích tay). | **Gate Tuần 2 (Go/Narrow/Pivot):** báo cáo A1–A3; 2 repo thật có phản hồi trực tiếp. |
| **Tuần 3** | Xây **Module 3 Verification Worker**: runner `fast-check`/`Hypothesis` + `Stryker`/`mutmut` trong ephemeral Docker sandbox (`--network=none`, cgroups timeout); Security 1-pager (**T3**). | Hoàn thành Concierge Audit cho **3 repo còn lại (đủ 5/5)**; trình bày kết quả & hỏi cam kết LOI / pilot pricing. | Sandbox cô lập pass egress block test; `>= 2` tín hiệu pilot / LOI trả phí. |
| **Tuần 4** | Xây **Bi-directional MCP Server** (4 tools cốt lõi + RBAC chặn agent approve/xóa invariant); GitHub App webhook + PR Comment 2 pha (**T1, T2**). | Ký onboarding kỹ thuật với **1–2 Design Partner** đầu tiên (ưu tiên chế độ `warn` + test trên repo thật). | End-to-end PR webhook → comment + kết nối Cursor MCP chạy thật; đạt ngưỡng latency p90 *(ước tính)*. |
| **Tuần 5** | Xây Web Studio tối giản (React Flow + ELK.js subgraph Blast-Radius + màn duyệt Invariants); triển khai token/compute cap & `ast_hash` caching (**T4**); đo chi phí/PR thực tế. | Thu thập feedback từ pilot trên `>= 15–20` PR thật; đo false-positive rate & phản ứng dev trong IDE. | Đóng băng feature MVP; chi phí/PR & false-positive trong ngưỡng kiểm soát. |
| **Tuần 6** | Seed kịch bản **Live Demo 3 Phút** (`acme-billing` có PR AI xanh giả tạo + fallback local Docker); polish PR report UX, sửa lỗi nghiêm trọng & chạy diễn tập toàn trình. | Tổng kết số liệu pilot Tuần 4–5 (case study thực chứng đầu tiên); chuẩn bị pitch & lộ trình **Tháng 3–9** (mở rộng M1, M4, M5). | **MVP Demo-Ready & Pilot Running:** hoàn thành live demo 3 phút không lỗi + ≥1 case study thật. |
