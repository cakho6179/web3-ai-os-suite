# PRD, Startup Canvas & Kế hoạch Kiểm chứng — ContextOps / AgentRoom

> **Tài liệu:** Chiến lược Sản phẩm (*Startup Canvas*), Đánh giá Cơ hội, PRD cho MVP Wedge (4–6 tuần & Hackathon-Ready), Kế hoạch Kiểm chứng 2 Tuần, Phân tích Rủi ro Pre-Mortem và Lộ trình Thực thi 6 Tuần.
> **Sản phẩm:** **ContextOps / AgentRoom** — *Multiplayer Agent Operations, Shadow-Staging & Decision-Context Workspace*.
> **Tài liệu liên quan:** [Kiến trúc Kỹ thuật (`architecture.md`)](./architecture.md)
> **Quy ước độ tin cậy:** Mọi số liệu thị trường trích dẫn giữ nguyên từ dữ liệu thực chứng 2025–2026 đã kiểm chứng. Mọi con số tài chính dự phóng, giá bán, chi phí hạ tầng, thời gian build, SLA và ngưỡng kinh doanh mục tiêu đều được gắn nhãn *(ước tính)* hoặc *(giả định)*. Mọi đơn vị tiền tệ ghi bằng `USD`.

---

## 1. Đánh giá Cơ hội & Startup Canvas (Paweł Huryn)

### 1.1. Kiểm tra Nhanh: Nỗi đau Cấp bách & Điểm uốn "Why Now"

*(Áp dụng khung `evaluating-startup-ideas` trên dữ liệu thực chứng 2025–2026)*

- **Bằng chứng "Vực thẳm 80%" (Dữ liệu thực chứng):** Khoảng **~88%** tổ chức đã sử dụng AI ở mức độ nào đó (khảo sát McKinsey), nhưng chỉ **20%–23%** thực sự scale được agentic AI vào production trong ít nhất một bộ phận (khoảng **~40%** ở doanh nghiệp doanh thu >1 tỷ USD). Chỉ **~20%** có khung quản trị (*governance*) trưởng thành cho hệ thống đa tác tử.
- **Nguy cơ hủy dự án & lãng phí (Dữ liệu thực chứng):** **Gartner** dự báo **>40%** dự án agentic AI sẽ bị hủy bỏ vào cuối năm 2027 do chi phí token/vận hành mất kiểm soát, thiếu kiểm soát hành vi và không chứng minh được ROI. Dữ liệu **S&P Global / MIT NANDA** ghi nhận tới **~42%** doanh nghiệp phải dừng phần lớn sáng kiến AI giai đoạn đầu.
- **Điểm uốn cấu trúc "Why Now" (Dữ liệu thực chứng):** Luận điểm **"Context Graphs & Decision Traces"** (Foundation Capital, cuối 2025–2026) chỉ ra sự sụp đổ của mô hình chỉ lưu trạng thái cuối trong SaaS cũ (Salesforce, SAP, Workday, Jira, Zendesk). Khi AI agent bắt đầu thực thi hành động xuyên hệ thống, tổ chức đối mặt ngay với nỗi đau *hair-on-fire*: không thể giao quyền ghi dữ liệu thật cho agent nếu không có **chế độ diễn tập Shadow trên ca thật**, **hộp thư ngoại lệ cộng tác người–agent**, và **bộ nhớ dấu vết quyết định**.
- **Quy mô thị trường (Dữ liệu thực chứng):** Chi tiêu trực tiếp cho phần mềm agentic và điều phối (*orchestration*) đạt **7–15 tỷ USD** (định nghĩa rộng **>20 tỷ USD**); mảng AI GRC/Governance phát triển thành thị trường tỷ đô.

---

### 1.2. Startup Canvas — Phần A: Chiến lược Sản phẩm (9 thành phần)

#### (1) Vision (Tầm nhìn)
Trở thành **phòng điều hành tin cậy và bộ nhớ quyết định sống** cho mọi doanh nghiệp triển khai AI agent — biến tỷ lệ thất bại >40%–80% của các sáng kiến agentic thành quy trình vận hành an toàn, minh bạch, cộng tác mượt mà giữa con người và tác tử, nơi mỗi ngoại lệ hôm nay giúp hệ thống thông minh và sinh lời hơn vào ngày mai.

#### (2) Market Segments (Phân khúc Thị trường & JTBD)

| Phân khúc | Quy mô & Đặc điểm *(giả định ICP)* | Job-to-be-Done (JTBD) | Kết quả mong muốn & Ràng buộc |
| :--- | :--- | :--- | :--- |
| **Phân khúc 1 (BEACHHEAD): Mid-Market B2B SaaS / Fintech Operations** *(Chọn trước)* | 150–1.500 nhân sự; xử lý 5.000–50.000 ticket hỗ trợ/tháng *(giả định)*; vận hành xuyên **Zendesk/Linear + Stripe + Postgres nội bộ + Slack** | *"Khi muốn tự động hóa xử lý khiếu nại, hoàn tiền và SLA ngoại lệ bằng agent, hãy giúp tôi chứng minh trước trên ca lịch sử và giữ quyền duyệt ca rủi ro để tôi không làm mất tiền hay mất khách VIP."* | Ràng buộc: không có đội ngũ AI Infra khổng lồ; FinOps và Support Lead cần UI nghiệp vụ dễ dùng, triển khai trong vài ngày *(ước tính)*. |
| **Phân khúc 2 (Mở rộng): Enterprise Operations (Fintech, Logistics, Insurtech)** | >1.500 nhân sự; nhiều hệ thống legacy + quy định kiểm toán gắt (SOC 2, ISO 42001, EU AI Act) | Quản trị tập trung hàng chục agent xuyên phòng ban, phân quyền đa tầng (`T0–T3`), bằng chứng kiểm toán bất biến và kiểm soát trần chi phí. | Ràng buộc: cần SSO/SCIM, VPC/self-host, quy trình procurement dài. |
| **Phân khúc 3 (Cầu nối PLG): AI Engineering & Applied AI Teams** | Team kỹ thuật nội bộ đã dựng agent bằng LangGraph/CrewAI/n8n nhưng bị chặn ở bước duyệt production bởi Ops/Legal/CFO | Đưa agent từ demo staging lên production nhanh chóng mà không phải tự build hộp thư human-in-the-loop, shadow proxy và dashboard ROI. | Ràng buộc: ghét vendor lock-in, đòi hỏi tích hợp MCP/OpenTelemetry sạch. |

**Tại sao chọn Phân khúc 1 (B2B Support Escalation & Billing/Refund Ops) làm beachhead?**
- **Đau cấp bách & đo được bằng tiền mặt:** Sai sót ở luồng hoàn tiền, gia hạn SLA hay điều chỉnh hóa đơn gây thiệt hại tài chính ngay lập tức và khiến lãnh đạo chần chừ không dám bật agent tự động.
- **Xuyên hệ thống — điểm mù của incumbent:** Ngoại lệ nằm rải rác giữa Zendesk/Linear, Stripe, Postgres nội bộ và thread Slack, đúng nơi Agentforce hay ServiceNow yếu nhất.
- **Tập trung cao độ về *schlep blindness*:** Nhiều startup chỉ muốn làm tracing backend sạch đẹp cho dev; rất ít đội chịu giải bài toán bẩn (*operational schlep*) gồm virtualization ghi thật, đồng bộ người duyệt đa vai trò và gom dấu vết Slack thành tiền lệ có cấu trúc.

#### (3) Relative Costs (Định vị Chi phí Tương đối)
- **Chiến lược:** **Định vị Giá trị Khác biệt (Differentiated Value)** — không chạy đua làm công cụ logging giá rẻ (như OSS tracing), vì giá trị nằm ở *giảm rủi ro mất tiền/mất khách và chứng minh ROI thực*.
- **Tối ưu chi phí bên trong:** Theo kiến trúc *Library-First* (Postgres + `pgvector`, OPA/Cedar, Temporal/DBOS, OTel), chi phí COGS hạ tầng giữ gọn gàng, chỉ tốn compute LLM khi chạy Replay hoặc suy luận live, đồng thời tận dụng Durable Pause để tiêu **0 token** trong thời gian chờ người duyệt.

#### (4) Value Proposition (Đề xuất Giá trị & Value Curve)

**Cho Phân khúc Beachhead (VP Ops / Head of Support + AI Eng Lead):**
- **What before (Trước đây):** Team kỹ thuật dựng xong agent demo rất nhanh nhưng mắc kẹt nhiều tháng trước cửa production. Tech dùng Langfuse/LangSmith xem trace JSON mà Ops không đọc nổi; sếp hỏi *"chạy 200 ca tuần trước thì agent sẽ hoàn nhầm bao nhiêu tiền?"* thì không ai trả lời được. Khi ngoại lệ xảy ra, nhân viên chốt quyết định rời rạc trên Slack — mất sạch lý do và phiên bản chính sách.
- **How (Cách AgentRoom giải quyết):** Cung cấp 1 workspace thống nhất: **Shadow-Mode Replay** chạy lại dữ liệu lịch sử thật (chặn 100% lệnh ghi qua Interceptor Proxy) + **Multiplayer Command Inbox** cho Support/FinOps duyệt/sửa các ca vượt ngưỡng mà không treo worker + **Living Context Graph** tự động kết tinh lý do sửa thành tiền lệ và regression eval + **Audit Vault & ROI Ledger** gắn chặt kết quả T+30.
- **What after (Sau khi dùng):** Rút ngắn thời gian phê duyệt đưa agent lên production từ nhiều tháng xuống vài tuần *(ước tính)*; ngăn chặn trực tiếp rủi ro hoàn tiền sai/vượt trần; biến tri thức ngầm trong Slack thành tài sản số tái sử dụng được; chứng minh ROI bằng con số thực trước CFO/ban điều hành.
- **Alternatives & Value Curve *(đánh giá so sánh định tính từ dữ liệu thị trường 2025–2026 — Suy luận tổng hợp)*:**

| Tiêu chí giá trị | Langfuse / LangSmith / Arize / AgentOps / Galileo | n8n / Dify / Temporal | Salesforce Agentforce / ServiceNow / MS Copilot | Zep / Antcluster / CloneDesk | **ContextOps / AgentRoom** |
| :--- | :---: | :---: | :---: | :---: | :---: |
| Observability / Tracing kỹ thuật cho Dev | Rất cao | Thấp–TB | TB | Thấp | **Cao** (chuẩn OTel/tương thích Langfuse) |
| Shadow Replay trên dữ liệu thật & chặn side-effect | Thấp | Rất thấp | Thấp | Không | **Rất cao** (lõi khác biệt) |
| Multiplayer Inbox cho Ops/FinOps phi kỹ thuật | Không | Thấp (form cơ bản) | TB (chỉ nội bộ hệ sinh thái) | Không | **Rất cao** (CRDT + Slack sync) |
| Context Graph & Decision Trace xuyên hệ thống | Không | Không | Thấp (khóa walled garden) | Cao (API/ontology backend) | **Rất cao** (gắn thẳng UI duyệt) |
| Kiểm soát chi phí token, Circuit Breaker & Audit Vault | TB | Thấp | TB | Không | **Rất cao** |
| Độc lập hệ sinh thái (Zendesk + Stripe + PG + Slack) | Cao | Cao | **Rất thấp** (khóa chặt) | Cao | **Rất cao** |

#### (5) Explicit Trade-offs (Chủ động KHÔNG làm gì)
1. **KHÔNG xây lại LLM tracing/prompt IDE cạnh tranh trực tiếp với Langfuse/LangSmith** — tích hợp xuất chuẩn OpenTelemetry/Langfuse thay vì giành màn hình debugger của dev.
2. **KHÔNG xây trình kéo-thả workflow tổng quát cạnh tranh với n8n/Dify** — AgentRoom quản trị, diễn tập và điều phối *hành động & quyết định*, không thay thế nơi dev viết logic agent.
3. **KHÔNG hỗ trợ ngay 100+ SaaS connector ở giai đoạn đầu** — khóa chặt bộ 4 hệ thống của wedge (Zendesk/Linear, Stripe, Postgres, Slack) cho tới khi đạt lặp lại thương mại.
4. **KHÔNG tự huấn luyện foundation model** — model-agnostic, tối ưu định tuyến và guardrail xác định.
5. **KHÔNG nhắm bài toán AI Security/WAF/prompt-injection firewall thuần túy** (vùng đã bão hòa >2 tỷ USD vốn và M&A lớn) — chỉ giữ bảo mật ở tầng thực thi quyền hành động (*credential brokering, policy gate, RBAC/ABAC*).
6. **KHÔNG bán kiểu "tư vấn AI trọn gói không có nền tảng"** — concierge chỉ dùng 2 tuần đầu để thu thập ca Shadow kiểm chứng.

#### (6) Key Metrics (Chỉ số Trọng tâm)
- **North Star Metric:** **Weekly Verified Autonomous & Assisted Actions (WVAA)** — số hành động nghiệp vụ thực tế hàng tuần đã đi qua cổng chính sách/Shadow hoặc được cộng tác duyệt và có gắn **Decision Trace** hợp lệ kèm theo dõi kết quả.
- **OMTM Quý đầu *(ước tính mục tiêu)*:** **Shadow-to-Live Graduation Rate** — tỷ lệ khách hàng pilot hoàn tất chạy Shadow Replay 200 ca lịch sử và chuyển ít nhất 1 quy trình ngoại lệ sang chế độ Live có kiểm soát (mục tiêu >= 40% số đội pilot *(giả định)*).
- **Guardrail Metrics:** Tỷ lệ sự cố ghi nhầm ở chế độ Shadow (`= 0%` tuyệt đối), **Human-Agent Agreement Rate** tăng dần theo số tiền lệ được thăng cấp, và chi phí token trên mỗi ca giải quyết thành công (*Cost per Resolved Case*).

#### (7) Growth (Động lực Tăng trưởng & Kênh)
- **Mô hình Lai (Hybrid PLG-Wedge → SLG-Expansion):**
  - *Đầu phễu kỹ thuật (PLG):* Bản mã nguồn mở nhẹ / self-host Docker cho **Shadow Interceptor Proxy** + template **200-case Replay Report** giúp AI Engineer tự chạy thử trên dữ liệu sandbox/ẩn danh và xuất báo cáo HTML/PDF gửi sếp (*viral internal artifact*).
  - *Chốt hợp đồng & Mở rộng (SLG):* Báo cáo *Shadow Risk & ROI Audit* mở cửa trực tiếp vào VP Ops / CFO / CISO để ký pilot hàng năm, sau đó mở rộng từ *Support & Billing* sang *Sales Discount Approval*, *Procurement Exceptions* và *RevOps*.
- **Kênh ưu tiên:** (1) Outbound có mục tiêu bằng *Concierge Shadow Audit* cho các công ty B2B SaaS đang tuyển AI Eng / Head of Support; (2) Nội dung kỹ thuật chuyên sâu về *"Vì sao 80% agent chết trước cửa production"* & case study kiểm toán thực tế; (3) Hệ sinh thái đối tác agency/SI triển khai AI agent cho mid-market (reseller/co-sell).

#### (8) Capabilities (Năng lực Cốt lõi — Build vs Partner)

| Năng lực | Build (Tự xây — lõi lợi thế) | Partner / Adopt (Dùng sẵn) |
| :--- | :--- | :--- |
| Shadow Interceptor & Snapshot Virtualization | **Build** (bảo vệ zero-side-effect & time-travel fork) | — |
| Decision-Context Graph, UI Inbox & Precedent Flywheel | **Build** (giao diện cộng tác + học tiền lệ + eval loop) | Yjs/Liveblocks (CRDT), Postgres + `pgvector` |
| Durable Workflow Engine | — | **Adopt** Temporal / DBOS |
| Policy Evaluation Engine | — | **Adopt** OPA (Rego) / AWS Cedar |
| Foundation Models & Gateway | — | **Partner** OpenAI / Anthropic / Google qua LiteLLM |
| Technical LLM Tracing | — | **Partner / Interop** OpenTelemetry, Langfuse, Arize Phoenix |
| Chứng nhận kiểm toán độc lập (SOC 2 / ISO 42001) | — | **Partner** Vanta/Drata + đơn vị audit độc lập |

#### (9) Can't/Won't Test (Hào Phòng thủ Tổng thể)
Tại sao đối thủ **không thể (Can't)** hoặc **không muốn (Won't)** sao chép tổ hợp chiến lược này?
- **Observability point-tools (Langfuse, LangSmith, Arize, Galileo):** *Won't* — mô hình sản phẩm và DNA đội ngũ hướng tới developer; xây hộp thư cộng tác FinOps/Support, xử lý quorum phê duyệt và virtualization ghi thật cho từng ERP/billing là *business pivot* làm loãng định vị.
- **Incumbent Walled Gardens (Salesforce Agentforce, ServiceNow, MS Copilot):** *Won't* — động lực doanh thu của họ là giữ khách hàng trọn đời trong hệ sinh thái đơn nhất; họ không có động cơ tạo công cụ trung lập điều phối hoàn tiền xuyên Zendesk + Linear + Stripe + Postgres ngoài hệ thống.
- **Context-Graph Backends (Zep, Antcluster, CloneDesk):** *Can't (ngắn hạn)* — chỉ có API backend thì không thu thập được *sự kiện vàng* nhất: **chỉnh sửa tham số và lý do bằng lời của con người ngay tại thời điểm duyệt ngoại lệ** (`HumanOverride`). Không có UI cộng tác ở điểm ra quyết định thì đồ thị luôn rỗng dữ liệu nguyên nhân.
- **Workflow Builders (n8n, Dify, Temporal):** *Won't* — phục vụ tầng thực thi tổng quát không opinionated; không thể duy trì kho tiền lệ nghiệp vụ, hash-chained Audit Vault và ROI Ledger theo kết quả T+30 cho từng ngành dọc.
- **Hiệu ứng khép kín (*Holistic Reinforcement*):** M2 phát hiện rủi ro → đẩy sang M3 để người sửa → M4 biến sửa đổi thành tiền lệ + test hồi quy cho M2 → M5 đo kết quả T+30 để tự mở quyền M1. Sao chép 1 tính năng lẻ sẽ không tái tạo được tài sản **Decision Trace tích lũy theo từng doanh nghiệp** (switching cost tăng mạnh theo thời gian).

---

### 1.3. Startup Canvas — Phần B: Mô hình Kinh doanh *(Toàn bộ số tài chính là ước tính / giả định)*

#### (10) Cost Structure *(ước tính)*
- **Chi phí biến đổi theo mức dùng (COGS — mục tiêu biên gộp 70%–80% *(ước tính)*):**
  - Cloud compute cho Durable Workers, Proxy & PostgreSQL + `pgvector`: ~80–250 USD/tenant/tháng ở quy mô mid-market *(giả định)*.
  - Storage snapshot & WORM Audit Vault (S3 Object Lock): ~15–60 USD/tenant/tháng *(giả định)*.
  - Chi phí LLM nền cho tóm tắt Decision Trace, clustering tiền lệ & shadow replay (phần lớn khách hàng BYO key cho agent live; phí replay/eval tính theo gói): ~40–200 USD/tenant/tháng *(giả định)*.
- **Chi phí cố định định kỳ (OpEx giai đoạn đầu — đội 5–8 người *(giả định)*):**
  - Nhân sự kỹ thuật full-stack, distributed systems & GTM founder-led.
  - Bảo mật, kiểm toán SOC 2 Type II, hạ tầng CI/CD, pháp lý hợp đồng B2B/DPA.
- **Quy mô hóa chi phí:** Chi phí infra tăng dưới tuyến tính nhờ Durable Pause (0 token khi chờ người) và snapshot đọc dùng chung khi fork replay; chi phí R&D tích hợp connector được tái sử dụng qua chuẩn MCP.

#### (11) Revenue Streams & Unit Economics hướng tới 100 triệu USD ARR *(ước tính / giả định)*

**Mô hình định giá Lai (Hybrid Platform + Action/Outcome-Based):**
Tránh chỉ bán theo *per-seat* (vì agent thành công sẽ làm giảm số ghế Support!) và tránh tính thuần *token markup* (khách hàng rất ghét vì không đoán trước ngân sách):

| Gói dịch vụ *(giả định)* | Đối tượng | Mức giá đề xuất *(ước tính)* | Bao gồm gì |
| :--- | :--- | :--- | :--- |
| **Core Shadow (Starter / PLG)** | Đội AI Eng thử nghiệm | **0 USD** (OSS/Sandbox) hoặc **1.500 USD/tháng** *(giả định)* | 1 workflow, Replay tối đa 1.000 ca/tháng, giữ trace 30 ngày |
| **Growth Ops (Beachhead)** | Mid-Market B2B SaaS | **4.000–6.000 USD/tháng** *(giả định, ~50–72K USD/năm)* | 3–5 workflow xuyên hệ thống, Multiplayer Inbox không giới hạn ghế approver nhẹ, 10.000 verified actions/tháng, giữ Decision Trace 1 năm, phí vượt hạn mức **0.08–0.15 USD / verified action** *(giả định)* |
| **Enterprise Governance** | Enterprise & Regulated | **120K–300K USD/năm** *(giả định, trung bình ~180K USD ACV)* | VPC/BYOC/Self-host, SSO/SCIM, S3 WORM Audit Vault (EU AI Act/ISO 42001 ready), không giới hạn quy trình, SLA riêng |

**Bài toán đường tới 100 triệu USD ARR *(giả định kịch bản cân bằng Bottom-Up)*:**
- **Nhánh Mid-Market (Growth Ops):** ~800 khách hàng × ACV trung bình **60.000 USD/năm** = **48 triệu USD ARR** *(ước tính)*.
- **Nhánh Enterprise (Governance & Multi-Workflow):** ~290 khách hàng × ACV trung bình **180.000 USD/năm** = **52,2 triệu USD ARR** *(ước tính)*.
- **Tổng cộng:** **~100,2 triệu USD ARR** với tổng cộng **~1.090 khách hàng doanh nghiệp** *(ước tính/giả định)* — hoàn toàn khả thi về mặt quy mô so với chi tiêu trực tiếp **7–15 tỷ USD** (định nghĩa rộng **>20 tỷ USD**) cho phần mềm agentic & orchestration và phân khúc tỷ đô AI GRC/Governance *(dữ liệu thực chứng)*.
- **Độ bất định lớn nhất cần kiểm chứng sớm:** (1) Khách hàng có sẵn sàng trả **4.000–6.000 USD/tháng** *(giả định)* cho lớp quản trị & điều phối hay xem nó là chi phí "thuế an toàn"? (2) Tốc độ mở rộng ACV từ 1 quy trình (*Support/Billing*) sang quy trình thứ 2–3 trong vòng 12 tháng có đạt Net Dollar Retention >= 120% *(giả định)* hay không?

---

## 2. PRD cho MVP Wedge (4–6 Tuần & Hackathon-Ready)

### 2.1. Định nghĩa Wedge Sắc gọn
**Quy trình mục tiêu:** **B2B Support Escalation & Billing/Refund Ops** — nơi kết nối 4 hệ thống giàu ngoại lệ: **Zendesk / Linear** (ticket & kỹ thuật), **Stripe** (thanh toán/hoàn tiền/credit), **Postgres nội bộ** (hợp đồng, hạn mức SLA, lịch sử khách) và **Slack** (trao đổi phê duyệt ngầm).

**3 trụ cột MVP tạo vòng lặp khép kín:**
1. **Shadow Replay 200 ca lịch sử** (qua Shadow Interceptor Proxy — chặn 100% ghi thật, xuất báo cáo rủi ro & diff A/B).
2. **Durable Checkpoint Multiplayer Inbox** (tạm dừng ca ngoại lệ không treo worker, Support Lead & FinOps cùng chỉnh sửa/duyệt + đồng bộ Slack).
3. **Decision-Trace Graph tự học tiền lệ** (kết tinh lý do sửa thành Precedent tái sử dụng & sinh Regression Eval quay lại bước 1).

### 2.2. Scope In vs. Explicit Scope Out

| Hạng mục | Trạng thái | Ghi chú |
| :--- | :--- | :--- |
| Bộ dữ liệu 200 ca B2B Support/Refund lịch sử đã chuẩn hóa (sandbox/ẩn danh) + mô phỏng Stripe/Zendesk/Linear/PG | **Scope In (P0)** | Phục vụ cả live demo lẫn pilot ẩn danh |
| **M1:** Action-Schema Registry cho 6 hành động lõi (`read_ticket`, `read_account`, `draft_reply`, `issue_credit`, `create_refund`, `escalate_linear`) + OPA/Rego policy `v1` vs `v2` | **Scope In (P0)** | Đủ phô diễn Risk Tier `T0–T3` & policy gate |
| **M2:** Shadow Interceptor Proxy chặn ghi 100% + Batch Replay 200 ca + Time-Travel Fork từ bước `k` giữa 2 phiên bản policy | **Scope In (P0)** | Điểm "wow" mở màn |
| **M3:** Multiplayer Command Inbox (presence, comment, `approve_with_edit`, quorum `T3` 2 người) + Durable Pause/Resume + webhook Slack giả lập/thật | **Scope In (P0)** | Cốt lõi cộng tác người–agent |
| **M4:** Canonical Decision Graph (Postgres + `pgvector`) + tìm kiếm tiền lệ tương tự + Promote Precedent 1-click + sinh tự động Regression Eval Case | **Scope In (P0)** | Chứng minh flywheel |
| **M5:** Bộ đếm budget token/USD + loop breaker + bảng ROI ròng cơ bản (mô phỏng T+30 từ dữ liệu outcome mẫu) + export Audit Evidence Bundle JSON/PDF | **Scope In (P1)** | Rút gọn vừa đủ cho MVP & demo |
| Tích hợp thực tế với 20+ SaaS khác (Salesforce, SAP, Workday, Jira Server) | **Scope Out** | Chỉ làm sau pilot lặp lại |
| SSO SAML / SCIM, HA Kubernetes, đa vùng, SOC 2 chính thức | **Scope Out** | Lộ trình Enterprise sau MVP |
| Trình kéo-thả xây dựng agent/workflow từ đầu | **Scope Out** | Tương thích agent sẵn có |
| Tự động huấn luyện/fine-tune mô hình riêng | **Scope Out** | Không cần cho wedge |
| Mobile app bản địa | **Scope Out** | Web responsive + Slack action card là đủ |

### 2.3. Chi tiết 3 Core User Flows

#### Flow 1: Batch Shadow Staging & Policy Fork Replay (200 ca lịch sử)
- **Trigger:** AI Engineer hoặc VP Ops bấm *"Run Shadow Replay"* chọn tập 200 ca lịch sử (`dataset_b2b_q1`), chọn Agent v1.2 + `refund_policy_v2.4` (hoặc chọn so sánh song song với `v2.3`).
- **System Processing:**
  1. Scheduler tạo `AgentRun` chế độ `shadow` cho từng ca, nạp pinned read snapshots từ MinIO/S3.
  2. Mọi lệnh gọi tool đi qua Shadow Interceptor Proxy; các hành động ghi (`create_refund`, `issue_credit`) bị chặn ở tầng mạng và chuyển thành `simulated_diff`.
  3. OPA/Rego đánh giá từng hành động theo Risk Tier; hệ thống so sánh đề xuất của agent với kết quả lịch sử người từng xử lý (*Human Ground Truth*).
  4. Bộ tổng hợp tính toán: tỷ lệ đồng thuận, số ca vượt trần rủi ro, chênh lệch tiền hoàn dự kiến (USD), chi phí token/USD, và đánh dấu top 10 ca lệch nghiêm trọng nhất.
- **UI / Output:** Màn hình **Shadow Lab** hiển thị bảng tổng quan đối chiếu A/B (v2.3 vs v2.4), biểu đồ phân bổ theo Risk Tier, danh sách ca đỏ (*High Financial Variance*), và nút **Time-Travel Fork** trên từng dòng ca để chạy lại từ bước `k`.
- **Success Criteria:** Hoàn tất replay 200 ca trong <= 5 phút *(ước tính mục tiêu với concurrency hợp lý)*; **0** lệnh ghi lọt ra sandbox/Stripe thật; người dùng nhìn ra ngay chính sách nào gây thất thoát nhiều nhất trong 30 giây đọc màn hình.

#### Flow 2: Multiplayer Exception Approval & Human Override (Durable Checkpoint)
- **Trigger:** Một ca live (hoặc ca replay được nâng cấp thành mô phỏng live) phát hiện khách B2B đòi hoàn tiền `1.200 USD` do sự cố downtime vượt SLA ngoài hạn 30 ngày → vượt ngưỡng tự động `250 USD` của `refund_policy_v2.4`.
- **System Processing:**
  1. Proxy phân loại hành động `T3` (yêu cầu quorum 2 người: `support_lead` + `finops_approver`), ghi `TrajectoryCheckpoint`, cập nhật trạng thái `paused_human` và **nhả worker** (0 token trong lúc chờ).
  2. M3 đẩy thẻ cảnh báo vào **Command Inbox** và gửi message deep-link vào kênh Slack `#ops-escalations`.
  3. Trong phòng xử lý, 2 thành viên cùng xem ngữ cảnh hợp nhất (ticket Zendesk, lịch sử invoice Stripe, log downtime Postgres, **tiền lệ tương tự #P-14 từ M4**). Support Lead để lại ghi chú & sửa tham số từ `1.200 USD cash refund` → `600 USD SLA credit` kèm `reason_code = SLA_OUTAGE_PARTIAL_CREDIT` và mô tả lý do.
  4. FinOps Approver xác nhận chữ ký thứ 2 → quorum đạt → M3 gửi signal `ResumeWorkflow` kèm `after_args` đã ký và `idempotency_key`.
  5. Proxy thực thi lệnh thật (hoặc mock Stripe endpoint có kiểm tra header `Idempotency-Key`), ghi biên nhận và đẩy sự kiện vào `decision_events` hash-chained.
- **UI / Output:** Thẻ phòng cộng tác hiển thị avatar presence trực tiếp, khung so sánh `Before/After Args`, ô bắt buộc chọn `reason_code` + lý do, huy hiệu quorum `2/2 Approved`, và trạng thái thực thi `Executed`.
- **Success Criteria:** Toàn bộ thao tác chỉnh sửa + duyệt 2 người hoàn tất dưới 60 giây; reload trình duyệt hoặc restart worker giữa lúc chờ duyệt vẫn khôi phục nguyên vẹn trạng thái mà **không** mất checkpoint hay gọi trùng Stripe.

#### Flow 3: Decision-Trace Precedent Reuse, Eval Generation & ROI Attribution
- **Trigger:** Ngay khi Flow 2 phát sự kiện `HumanOverrideRecorded` & `ActionExecutionDispatched` (hoặc khi người dùng bấm *"Promote to Precedent"*).
- **System Processing:**
  1. M4 kết tinh `DecisionTrace` bất biến nối `Entity` + `PolicyVersion` + `HumanOverride` + chữ ký số và tính `pgvector` embedding.
  2. M4 phát hiện mẫu ngoại lệ tương tự các ca trước, đề xuất thẻ **Candidate Precedent** (kèm điều kiện áp dụng và giới hạn trần). Admin duyệt thăng cấp lên `active`.
  3. Đồng thời, M4 tự động xuất 1 **Regression Eval Case** (kèm expected output đã chỉnh sửa của con người) gắn vào suite của M2.
  4. Khi có sự kiện kết quả T+30 (`OutcomeRecord`: khách gia hạn, không chargeback/dispute), M5 cập nhật **ROI Ledger** (so sánh tiền tiết kiệm so với hoàn toàn bộ `1.200 USD` + giờ công tiết kiệm trừ chi phí token) và M4 tăng điểm tin cậy cho tiền lệ đó.
- **UI / Output:** Màn hình **Context Graph Explorer** hiển thị trực quan chuỗi nhân quả (`Ticket → Policy → Override → Precedent → Eval → Outcome`), nút xuất **Audit Evidence Bundle (JSON/PDF)** và chỉ số ROI ròng cộng dồn.
- **Success Criteria:** Khi chạy lại bộ Regression Eval trên M2 hoặc khi xuất hiện ca tương tự mới, hệ thống **tự động truy hồi đúng tiền lệ vừa tạo** kèm trích dẫn rõ ràng `CITED_PRECEDENT` và nguồn người duyệt.

### 2.4. Yêu cầu Chức năng (FR) & Phi chức năng (NFR)

#### Yêu cầu Chức năng (FR)
- **FR-01:** Đăng ký action schema dạng JSON Schema/Zod kèm Risk Tier (`T0–T3`) và compensating action.
- **FR-02:** Quản lý phiên bản chính sách (`PolicyVersion`) bất biến sau khi publish (OPA/Rego hoặc rule JSON biên dịch).
- **FR-03:** Chặn 100% lệnh ghi bên ngoài ở chế độ `shadow` và `fork_replay` ngay tại tầng proxy.
- **FR-04:** Nạp batch 200 ca lịch sử, chạy song song có giới hạn concurrency và xuất bảng so sánh diff A/B giữa 2 phiên bản policy/model.
- **FR-05:** Hỗ trợ **Time-Travel Fork** từ bất kỳ `TrajectoryCheckpoint` nào mà không lặp lại read calls của các bước `0..k-1`.
- **FR-06:** Pause/Resume bền vững chờ duyệt người (không giữ worker thread, không tiêu token).
- **FR-07:** Hộp thư Multiplayer hỗ trợ presence realtime, bình luận, chỉnh sửa tham số đề xuất (`approve_with_edit`), từ chối (`reject`) và quorum 2 người cho `T3`.
- **FR-08:** Đồng bộ hai chiều cảnh báo/deep-link với Slack (tối thiểu webhook + mock fallback trong demo).
- **FR-09:** Bắt buộc nhập `reason_code` và lý do văn bản cho mọi `HumanOverride` để đảm bảo không tạo "quyết định mù".
- **FR-10:** Tự động tạo `DecisionTrace` bất biến nối đủ `Entity`, `PolicyVersion`, `HumanOverride`, `signature_hash`.
- **FR-11:** Tìm kiếm tiền lệ tương tự bằng `pgvector` + lọc theo `exception_tags`/`policy_key` và thăng cấp `Precedent`.
- **FR-12:** Tự động sinh `Regression Eval Case` từ mỗi `HumanOverride` đẩy ngược về suite của M2.
- **FR-13:** Ngắt mạch runtime (`BreakerTripped`) khi vượt trần USD/run, trần ngày hoặc lặp tool signature >= 3 lần.
- **FR-14:** Xuất `Audit Evidence Bundle` (JSON + manifest băm SHA-256) và hiển thị bảng điều khiển ROI ròng cơ bản.

#### Yêu cầu Phi chức năng (NFR) *(toàn bộ là mục tiêu kỹ thuật ước tính)*
- **NFR-01 (Safety / Zero-Leak Shadow):** **0** tác dụng phụ ghi ra ngoài trong chế độ Shadow; xác minh bằng integration test tự động kiểm tra bộ đếm outbound write `== 0`.
- **NFR-02 (Durability & Idempotency):** 100% thao tác ghi live mang `idempotency_key` xác định; khởi động lại process API/worker giữa lúc pause không mất dữ liệu chờ duyệt và không thực thi trùng.
- **NFR-03 (Performance):** Latency đánh giá policy cục bộ `< 10 ms` p95 *(ước tính)*; cập nhật presence/comment multiplayer `< 500 ms` *(ước tính)*; truy hồi top-5 tiền lệ trên 10.000 traces `< 150 ms` *(ước tính)*.
- **NFR-04 (Audit Integrity):** Bảng `decision_events` chặn UPDATE/DELETE ở tầng DB trigger và kiểm tra toàn vẹn chuỗi băm (`verify_hash_chain` pass 100%).
- **NFR-05 (Security & Privacy):** PII tokenization trước khi gọi LLM; không lộ raw API key vào process chạy agent.
- **NFR-06 (Demo Reliability):** Khởi chạy toàn bộ stack bằng 1 lệnh `docker compose up` với chế độ fallback deterministic seed replay phòng trường hợp mất mạng hoặc LLM provider rate-limit khi live demo.
- **NFR-07 (Cost Efficiency):** Chi phí tiêu thụ token khi đang ở trạng thái `paused_human` = `0 USD`.

### 2.5. Kịch bản Live Demo 3 Phút ("Wow Moment")

| Mốc thời gian | Phân cảnh & Thao tác trên Màn hình | Lời dẫn trọng tâm | Hiệu ứng "Wow" |
| :--- | :--- | :--- | :--- |
| **0:00 – 0:25** | **Mở bài & Nỗi đau:** Slide 1 dòng số liệu: 88% dùng AI, nhưng chỉ 20%–23% scale được, Gartner dự báo >40% dự án bị hủy vì mất kiểm soát & ROI mờ. | *"Đội dev của bạn dựng xong AI agent hoàn tiền trong 2 tuần — nhưng bạn có dám bật nó lên tài khoản Stripe thật hôm nay không?"* | Đặt vấn đề sát sườn cho cả kỹ sư lẫn lãnh đạo nghiệp vụ. |
| **0:25 – 1:10** | **M2 — Shadow Replay 200 ca & Time-Travel Fork:** Hiển thị màn hình kết quả replay 200 ticket thật (sandbox) giữa Policy `v2.3` vs `v2.4`. Bấm lọc ca đỏ, chứng minh `Outbound Real Writes = 0`. Rẽ nhánh (*Fork*) 1 ca mẫu ở bước 3 bằng policy mới. | *"Thay vì thử trên khách thật, chúng tôi phát lại 200 ca lịch sử qua Shadow Proxy — chặn 100% lệnh ghi. Nhìn đây: đổi 1 dòng policy đã cứu 14.200 USD hoàn nhầm và chỉ ra đúng 9 ca ngoại lệ cần con người."* *(số minh họa từ bộ seed)* | Con số tiền cụ thể + bằng chứng chặn ghi 0 side-effect + tua thời gian (*Time-Travel*). |
| **1:10 – 2:05** | **M3 — Multiplayer Command Inbox (2 cửa sổ song song):** Mở ca hoàn tiền `1.200 USD` đang `paused_human` (0 token). Cửa sổ 1 (`Support Lead`) và cửa sổ 2 (`FinOps`) thấy avatar của nhau trực tiếp + tiền lệ `#P-14` tự bật ra bên phải. Lead sửa `1.200 USD` → `600 USD credit`, chọn lý do SLA. FinOps duyệt chữ ký `2/2` → proxy bắn lệnh với `Idempotency-Key` xanh lá. | *"Chờ duyệt 3 tiếng hay 3 ngày cũng tốn đúng 0 token. Support Lead và FinOps cộng tác ngay trên cùng 1 ca, thấy đúng tiền lệ cũ, sửa tham số và thực thi an toàn — mọi thứ không trôi mất trong Slack."* | Realtime multiplayer thực tế + pause/resume không treo worker + chỉnh tham số trực tiếp. |
| **2:05 – 2:45** | **M4 + M5 — Flywheel & Audit Bundle:** Chuyển sang tab **Decision Graph** thấy node `Ticket → Policy → Override → Precedent → Regression Eval` vừa mọc ra. Chuyển sang **ROI & Audit Vault**, bấm **Export Evidence Bundle** (hash chain verified) và cho thấy bộ eval M2 vừa tự tăng từ 200 lên 201 ca. | *"Mỗi lần con người sửa agent, hệ thống không quên đi: nó kết tinh tiền lệ, tự đẻ thêm 1 bài test hồi quy cho ngày mai và đóng gói sẵn bằng chứng kiểm toán hash-chained kèm ROI thực."* | Khoảnh khắc khép kín *Compound Flywheel* — khác hẳn point-tool tracing. |
| **2:45 – 3:00** | **Chốt thông điệp:** Hiện bảng giá trị ngắn gọn & lời kêu gọi pilot *Shadow Audit 200 ca miễn phí trong 48h*. | *"Observability chỉ cho bạn xem tại sao agent đã sai hôm qua. AgentRoom giúp bạn diễn tập trước, cộng tác đúng lúc, và biến mọi quyết định ngoại lệ thành lợi thế cạnh tranh."* | Câu chốt sắc, nhớ lâu, chuyển thẳng sang Q&A / pilot. |

> **Dự phòng kỹ thuật:** Chuẩn bị sẵn snapshot deterministic (`DEMO_OFFLINE_SEED=true`) kèm cache câu trả lời LLM để buổi demo 3 phút chạy mượt mà dù Wi-Fi hội trường chập chờn.

---

## 3. Kế hoạch Kiểm chứng Thị trường (2-Week Validation Experiments)

*(Tuân thủ nguyên tắc `evaluating-startup-ideas`: kiểm chứng bằng bằng chứng hành vi thực trước khi mở rộng code lớn)*

### 3.1. Ba Giả định Sống còn (Riskiest Assumptions)

| Mã | Giả định sống còn | Loại rủi ro | Nếu sai thì sao? |
| :--- | :--- | :--- | :--- |
| **RA-1** | Các đội B2B SaaS / Fintech có đủ **đau và cấp bách** về quy trình Support Escalation / Billing / Refund xuyên hệ thống đến mức sẵn sàng gửi 100–200 ticket thật (đã ẩn danh) để chạy Shadow Audit. | Desirability & Data Trust | Không lấy được dữ liệu thật để chứng minh ROI → không chuyển đổi sang pilot. |
| **RA-2** | Cả **Support/Ops Lead** (người dùng hàng ngày) lẫn **VP Ops / AI Eng Lead** (người duyệt mua) đều thấy sự khác biệt *10x* so với cách dùng hiện tại (Langfuse + Slack + spreadsheet) thay vì phản hồi lịch sự kiểu "hay đấy". | Value Proposition & Polarization | Rơi vào vùng *lukewarm indifference* — tính năng thừa, không đổi thói quen. |
| **RA-3** | Có đủ **Willingness-to-Pay (WTP)** tối thiểu **3.000–5.000 USD/tháng** *(giả định)* (hoặc ký Paid Pilot LOI) cho tổ hợp Shadow Staging + Multiplayer Inbox + Decision Trace Graph. | Business Viability | Không đạt được unit economics để vươn tới 100 triệu USD ARR. |

### 3.2. Thiết kế Thí nghiệm Chi phí Thấp (Tuần 1–2)

#### Thí nghiệm 1: Concierge Shadow Audit (100–200 ticket thật ẩn danh)
- **Mục tiêu:** Kiểm chứng **RA-1** & **RA-2** mà chưa cần connector tự động hoàn toàn.
- **Cách làm:** Tiếp cận 10–15 công ty B2B SaaS/Fintech (150–1.500 nhân sự *(giả định)*) đang triển khai chatbot/agent hỗ trợ; đề nghị làm **Shadow Audit 48h** trên file CSV/JSON 100–200 ca escalation/refund đã ẩn danh PII kèm bản PDF chính sách hoàn tiền hiện tại của họ.
- **Bàn giao:** 1 trang *Risk & Exception Diff Report* chỉ ra: (a) số ca agent sẽ hoàn tiền sai / trái chính sách, (b) số tiền rò rỉ ước tính, (c) danh sách tiền lệ đang nằm rải rác chưa được luật hóa.
- **Ngưỡng Pass / Fail *(giả định)*:**
  - **PASS:** >= **3/10** công ty đồng ý gửi dữ liệu thật ẩn danh và **>= 2** công ty yêu cầu giữ buổi workshop thứ 2 cùng Finance/Support Lead sau khi đọc báo cáo.
  - **FAIL:** 0–1 công ty chịu chia sẻ dữ liệu ngay cả khi đã ký NDA + ẩn danh → phải thu hẹp wedge sang dữ liệu ít nhạy cảm hơn (vd: ticket kỹ thuật/triaging trước khi đụng billing) hoặc cung cấp bản tự chạy on-prem ngay từ đầu.

#### Thí nghiệm 2: 20 Cuộc Phỏng vấn Chuyên sâu (Mom Test & Polarization Signal)
- **Đối tượng:** 20 người ngoài vòng bạn bè (8 VP Ops / Head of Support, 6 AI Engineering Lead, 6 FinOps / Risk & Compliance Lead).
- **Kịch bản hỏi (tập trung hành vi quá khứ, KHÔNG hỏi "bạn có thích ý tưởng không?"):**
  1. *"Lần gần nhất một AI automation hoặc bot xử lý sai hóa đơn/ticket khách VIP là khi nào? Chuyện gì đã xảy ra và team mất bao lâu để phát hiện?"*
  2. *"Hiện tại khi gặp ca hoàn tiền ngoại lệ cần 2 người duyệt, quyết định đó sống ở đâu? Tháng rồi có bao nhiêu lần team tranh cãi vì không biết tiền lệ cũ ở đâu?"*
  3. *"Điều gì đang chặn dự án AI agent lớn nhất của anh/chị chưa được bật toàn bộ lên production hôm nay?"*
  4. *"Nếu tôi chỉ giữ lại 1 trong 3 thứ — (A) Shadow replay trước khi bật, (B) Hộp thư duyệt ngoại lệ thay Slack, (C) Lưu dấu vết tiền lệ & audit ROI — anh/chị sẵn sàng cắt 2 thứ nào trước?"* *(buộc bộc lộ ưu tiên thật)*
  5. *"Team anh/chị đã từng bỏ tiền mua hoặc tự build nội bộ giải pháp nào để vá lỗ hổng đó chưa? Bao nhiêu giờ công?"*
- **Ngưỡng Pass / Fail *(giả định)*:**
  - **PASS:** >= **12/20** nhắc đến ít nhất 1 sự cố/tắc nghẽn thật trong 90 ngày qua; >= **8/20** bày tỏ phản ứng phân cực mạnh (*cực kỳ cần* hoặc *chỉ trích cụ thể rào cản thật*, thay vì khen chung chung); ít nhất 2 trong 3 trụ cột được chọn lặp lại làm ưu tiên số 1.
  - **FAIL:** Phần lớn trả lời *"chưa có agent nào đụng hành động ghi thật"* hoặc *"dùng Slack vẫn ổn rồi"* → cần dịch phân khúc lên công ty đã trưởng thành hơn hoặc đổi wedge.

#### Thí nghiệm 3: Pilot LOI & Pricing Smoke Test
- **Cách làm:** Với nhóm có phản hồi nóng nhất từ Thí nghiệm 1 & 2, gửi bản đề xuất **Design Partner 60 ngày** giá ưu đãi (ví dụ **2.000 USD/tháng** trong pilot, chuyển tiếp **4.500 USD/tháng** *(giả định)* nếu đạt tiêu chí thành công đo trước).
- **Ngưỡng Pass / Fail *(giả định)*:**
  - **PASS:** >= **2** chữ ký LOI có điều kiện rõ ràng (hoặc cam kết giờ công kỹ thuật nội bộ >= 1 tuần của đối tác để cắm sandbox).
  - **FAIL:** 0 khách chịu ký LOI/dành kỹ sư → rà lại định vị giá và kiểm tra lại giả thuyết *"thuế an toàn vs động cơ tăng doanh thu"*.

---

## 4. Phân tích Rủi ro Pre-Mortem

> **Bài tập tưởng tượng:** Giả sử ContextOps / AgentRoom ra mắt sau 14 ngày nữa và **thất bại** (khách hàng không kích hoạt, demo gặp sự cố, không ai chịu trả tiền). Truy ngược lại nguyên nhân:

### 4.1. Tigers (Rủi ro Thực sự — Cần hành động)

| Mã | Rủi ro (Tiger) | Mức độ khẩn cấp | Tác động nếu xảy ra |
| :--- | :--- | :---: | :--- |
| **T1** | **Rò rỉ side-effect hoặc kết quả Shadow Replay không lặp lại được** (non-deterministic giữa 2 lần chạy) | **Launch-Blocking** | Đánh mất 100% niềm tin kỹ thuật ngay trong demo/pilot đầu tiên; phá vỡ lời hứa cốt lõi của sản phẩm. |
| **T2** | **Chậm trễ/tắc nghẽn xin dữ liệu thật từ khách hàng** do lo ngại PII (dữ liệu Stripe, ticket khách VIP) | **Launch-Blocking** | Không có 100–200 ca thật để chạy Thí nghiệm 1 và chứng minh giá trị kinh doanh. |
| **T3** | **Trải nghiệm Multiplayer Inbox vẫn kém tiện hơn Slack** (thêm 1 tab phải mở → nhân viên bỏ rơi) | **Launch-Blocking** | M3 không thu thập được `HumanOverride` → M4 chết đói dữ liệu → sụp đổ flywheel. |
| **T4** | **Bị đánh đồng là "lại một công cụ observability giống Langfuse" hoặc "form duyệt đơn giản"** | **Launch-Blocking** | Không kích hoạt được ngân sách Ops/FinOps, rơi vào so sánh giá khốc liệt với OSS. |
| **T5** | **Độ trễ & chi phí LLM tăng vọt khi chạy Batch Shadow Replay 200+ ca** | **Fast-Follow** | Replay chậm làm nản lòng khi trải nghiệm self-serve; ăn mòn biên lợi nhuận gộp. |
| **T6** | **Ô nhiễm / mâu thuẫn tiền lệ (*Precedent Drift*)** — tiền lệ cũ vẫn được agent viện dẫn dù chính sách mới đã đổi | **Fast-Follow** | Gây quyết định sai theo quy tắc lỗi thời, tăng rủi ro kiểm toán. |
| **T7** | **Khó đo lường chính xác OutcomeRecord T+30** vì khách hàng chưa kết nối dữ liệu churn/dispute | **Fast-Follow** | ROI Ledger trông kém thuyết phục nếu thiếu nguồn kết quả thực. |
| **T8** | **Xung đột trách nhiệm phê duyệt nội bộ** (Support vs Finance không thống nhất ngưỡng `T2/T3`) | **Track** | Kéo dài thời gian onboarding nhưng có thể giải bằng bộ template chuẩn theo ngành. |

### 4.2. Paper Tigers (Lo ngại Bị thổi phồng — Không đốt nguồn lực sớm)
- **PT1: "OpenAI / Anthropic sẽ tích hợp sẵn tính năng tương đương nên chúng ta bị nghiền nát."**
  *Vì sao không quá đáng ngại:* Các hãng model tối ưu tầng suy luận và công cụ lập trình chung; họ **không** đi làm hộp thư quorum duyệt hoàn tiền đa hệ thống giữa Zendesk/Stripe/Postgres nội bộ/Slack kèm chính sách tài chính đặc thù từng doanh nghiệp.
- **PT2: "Cần Neo4j / đồ thị chuyên dụng ngay từ ngày 1 mới chạy được Context Graph."**
  *Vì sao không quá đáng ngại:* Với quy mô pilot và mid-market ban đầu (vài nghìn đến vài trăm nghìn node), PostgreSQL + `graph_edges` + recursive CTE + `pgvector` đơn giản hơn gấp bội, đảm bảo ACID và hoàn toàn đủ nhanh.
- **PT3: "Phải hỗ trợ 30+ connector ngay lúc ra mắt mới bán được."**
  *Vì sao không quá đáng ngại:* Một wedge sâu chạy hoàn hảo trên 4 hệ thống của bài toán hoàn tiền/escalation thuyết phục hơn nhiều so với 30 connector hời hợt.

### 4.3. Elephants (Lo ngại Ngầm Chưa ai Nói thẳng — Cần kiểm chứng)
- **E1: "Liệu phần lớn công ty Mid-Market có *thực sự* đang chạy agent có quyền ghi tiền/dữ liệu hôm nay, hay mới dừng ở chatbot chỉ đọc?"**
  *Cách kiểm chứng:* Đưa câu hỏi hành vi trực tiếp vào 20 cuộc phỏng vấn ở Tuần 1–2; nếu >70% mới chỉ đọc, định vị phải chuyển thành *"cây cầu giúp bạn an toàn bật quyền ghi lần đầu"* thay vì *"thay công cụ quản trị agent đang chạy"*.
- **E2: "Ai thực sự là người ký ngân sách: Engineering, Support Ops, Finance hay Security?"**
  *Cách kiểm chứng:* Trong thí nghiệm Pricing/LOI, theo dõi ai xuất hiện ở cuộc họp thứ 2 và tiền xuất phát từ cost center nào.
- **E3: "Đội nội bộ có đủ kiên nhẫn gánh *operational schlep* (làm sạch dữ liệu bẩn, hiểu chính sách hoàn tiền & dispute B2B) thay vì chỉ thích làm tính năng AI hào nhoáng không?"**
  *Cách kiểm chứng:* Thu thập phản hồi ẩn danh giữa đội ngũ trước tuần 3 và đánh giá chất lượng báo cáo Concierge Shadow Audit thực tế.

### 4.4. Bảng Action Plan cho Mọi Launch-Blocking Tiger

| Mã Tiger | Rủi ro | Biện pháp Giảm thiểu Cụ thể | Chủ sở hữu (Vai trò) | Mốc hoàn thành |
| :--- | :--- | :--- | :--- | :--- |
| **T1** | Rò rỉ side-effect / Replay thiếu nhất quán | (1) Khóa cứng network egress của worker shadow; không nạp live write credentials. (2) Lưu pinned read snapshots kèm `frozen_clock_iso` + `rng_seed`. (3) Viết automated test chứng minh `outbound_writes_in_shadow == 0` chạy trong CI trước khi demo. | Backend / Platform Lead | Cuối Tuần 2 |
| **T2** | Khách ngại chia sẻ dữ liệu PII để chạy Shadow Audit | Cung cấp **script ẩn danh cục bộ (open-source CLI scrubber)** chạy trên máy khách trước khi gửi file, cộng mẫu **NDA 1 trang** và bộ dữ liệu synthetic 200 ca chuẩn hóa để demo ngay không cần chờ dữ liệu thật. | Product Lead + Security Lead | Cuối Tuần 1 |
| **T3** | Nhân viên ngại mở thêm UI mới thay cho Slack | Xây **Slack Action Card deep-link 2 chiều**: nhận diện bối cảnh & tiền lệ ngay trên Slack, 1 click mở đúng ca trên AgentRoom với form đã điền sẵn (hoặc duyệt nhanh cho ca `T2` đơn giản) để tối thiểu hóa ma sát. | Frontend / Product Eng | Cuối Tuần 4 |
| **T4** | Bị đánh đồng với Langfuse / form duyệt đơn lẻ | Cố định thông điệp định vị & cấu trúc Demo 3 phút xoay quanh **bằng chứng hoàn tiền thực (USD) + Shadow Fork + Precedent Flywheel**; không mở đầu bằng màn hình log trace kỹ thuật. | PM / Founder GTM | Cuối Tuần 1 (tài liệu) & Tuần 5 (diễn tập) |

---

## 5. Kế hoạch Thực thi 6 Tuần (Week-by-Week Milestones)

*(Ước tính cho đội 2–4 người chạy sprint tập trung; song song kỹ thuật + kiểm chứng thị trường)*

| Tuần | Mục tiêu Chính (Engineering & Product) | Song song: Market Validation | Tiêu chí Hoàn thành (Exit Criteria) |
| :--- | :--- | :--- | :--- |
| **Tuần 1** | Khởi tạo monorepo, Docker Compose (`Postgres + pgvector`, `Redis`, `MinIO`), khóa SQL DDL Canonical Graph & Domain Events; dựng CLI ẩn danh PII & bộ seed **200 ca B2B Support/Refund lịch sử** (kèm mock Zendesk/Linear/Stripe/PG). | Soạn kịch bản phỏng vấn, chốt 15 target đầu tiên cho Concierge Shadow Audit; gửi NDA & mẫu dữ liệu ẩn danh. | `docker compose up` chạy sạch schema; `decision_events` trigger chặn UPDATE/DELETE hoạt động; **>= 5** lịch phỏng vấn được đặt. |
| **Tuần 2** | **M1 + M2 Core:** Xây Action-Schema Registry (`T0–T3`), tích hợp OPA/Rego (`v2.3` vs `v2.4`), hoàn thiện **Shadow Interceptor Proxy** chặn 100% lệnh ghi & batch runner replay 200 ca + **Time-Travel Fork** cơ bản. | Chạy 10/20 cuộc phỏng vấn sâu; thực hiện Concierge Shadow Audit đầu tiên bằng script bán tự động. | CI test pass `outbound_writes_in_shadow == 0`; replay đủ 200 ca ra bảng JSON diff A/B xác định; **>= 1** báo cáo audit gửi khách thật. |
| **Tuần 3** | **M3 Core:** Tích hợp Durable Pause/Resume (DBOS hoặc Temporal dev), xây **Multiplayer Command Inbox** (Next.js + Yjs presence/comment), form `approve_with_edit` + bắt buộc `reason_code`, quorum 2 người cho `T3` + Slack webhook/card. | Hoàn tất 20/20 cuộc phỏng vấn; gửi thêm 2–3 báo cáo Shadow Audit. Tổng hợp kết quả **RA-1 / RA-2**. | 2 trình duyệt sửa & duyệt cùng 1 ca realtime; restart worker giữa lúc `paused_human` không mất trạng thái, 0 token khi chờ, `Idempotency-Key` chống trùng Stripe mock. |
| **Tuần 4** | **M4 Core:** Kết tinh `DecisionTrace` bất biến từ mọi `HumanOverride`, bật `pgvector` truy hồi tiền lệ tương tự ngay trong Inbox, nút **Promote Precedent**, tự động sinh **Regression Eval Case** đẩy ngược về M2 + sơ đồ Graph Explorer trực quan. | Trình diễn prototype tương tác cho các đội phản hồi nóng nhất; chạy **Thí nghiệm 3 (Pricing & Pilot LOI)**. | Vòng lặp khép kín hoạt động: sửa 1 ca ở M3 → mọc node `DecisionTrace` ở M4 → M2 tự tăng từ 200 lên **201 eval cases** → ca tương tự mới tự trích dẫn tiền lệ. |
| **Tuần 5** | **M5 Lite & Hardening:** Bộ đếm budget USD/run + loop breaker (`>= 3` lần lặp tool signature), bảng **ROI Ledger** (từ kết quả T+30 mô phỏng/thực), xuất **Audit Evidence Bundle (JSON + SHA-256 chain check)**; thêm chế độ `DEMO_OFFLINE_SEED=true`. | Chốt phạm vi **Design Partner Pilot #1** (dữ liệu thật ẩn danh hoặc sandbox gắn Slack/Zendesk thật). | Toàn bộ test end-to-end & `verify_hash_chain` xanh; diễn tập Live Demo 3 phút đạt đúng **180 giây** với 0 lỗi. |
| **Tuần 6** | Đóng băng tính năng, tinh chỉnh UX trực quan, quay video backup 3 phút, chuẩn bị slide ngắn 5 trang khớp số liệu; triển khai môi trường sandbox cho **Pilot #1**. | Kickoff **Pilot #1** (mục tiêu chạy Shadow Replay trên dữ liệu đối tác trong 48h) + tổng kết Go/No-Go dựa trên ngưỡng Pass/Fail 3 giả định. | Live Demo Hackathon sẵn sàng (cả online lẫn offline fallback); **>= 1** pilot chính thức đi vào chạy thử sau demo. |
