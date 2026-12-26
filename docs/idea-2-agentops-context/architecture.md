# Kiến trúc Kỹ thuật — ContextOps / AgentRoom

> **Tài liệu:** Thiết kế Kiến trúc Hệ thống (*Multiplayer Agent Operations, Shadow-Staging & Decision-Context Workspace*)
> **Nguyên tắc thiết kế:** Clean Architecture / Domain-Driven Design (DDD), Library-First, Deterministic-First Guardrails, Zero-Side-Effect Shadowing
> **Phạm vi tài liệu:** Từ lõi Đồ thị Sống (*Canonical Decision & Context Graph*), đặc tả 5 module ghép nối (*composable*), cơ chế Shadow Interceptor & Durable Execution, đến bảo mật, kiểm soát chi phí AI và lộ trình tiến hóa MVP → Enterprise.
> **Quy ước độ tin cậy:** Mọi thông số SLA, chi phí hạ tầng, thời gian build và ngưỡng kỹ thuật mục tiêu đều ghi nhãn *(ước tính)* hoặc *(giả định)*. Dữ liệu thị trường tham chiếu từ nghiên cứu thực chứng 2025–2026 (chi tiết tại [prd-mvp-validation.md](./prd-mvp-validation.md)). Đơn vị tiền tệ ghi bằng `USD`.

---

## 1. Tổng quan Kiến trúc Hệ thống

### 1.1. Bối cảnh & Bài toán Kiến trúc

Theo dữ liệu thực chứng 2025–2026, khoảng **88%** tổ chức đã thử nghiệm hoặc sử dụng AI (khảo sát McKinsey), nhưng chỉ **20%–23%** thực sự đưa được agentic AI vào production ổn định ở ít nhất một bộ phận (khoảng **~40%** với doanh nghiệp doanh thu >1 tỷ USD), và chỉ **~20%** sở hữu khung quản trị (*governance*) trưởng thành cho hệ thống đa tác tử. **Gartner** dự báo **>40%** dự án agentic AI sẽ bị hủy vào cuối năm 2027 vì chi phí vận hành/token leo thang, thiếu kiểm soát hành vi và không chứng minh được ROI.

Điểm gãy kỹ thuật cốt lõi nằm ở hai lỗ hổng:
1. **Thiếu lớp diễn tập an toàn và cộng tác vận hành bền vững:** Các công cụ tracing kỹ thuật (Langfuse, LangSmith, Arize Phoenix, AgentOps, Galileo) chỉ là *gương chiếu hậu* cho developer; trong khi workflow builders (n8n, Dify, Temporal) thiếu cơ chế diễn tập **Shadow Mode** trên dữ liệu lịch sử thật và không có hộp thư cộng tác người–agent cho ngoại lệ nghiệp vụ.
2. **Đứt gãy dấu vết ra quyết định (*Decision Trace*):** Theo luận điểm *Context Graphs & Decision Traces* (Foundation Capital, cuối 2025–2026), các System of Record cũ (Salesforce, SAP, Workday, Jira, Zendesk) chỉ lưu *trạng thái cuối* (ví dụ: hoàn tiền đơn #912, giảm giá 20%) mà làm bốc hơi ngữ cảnh sống: *tại sao ngoại lệ được duyệt, ai duyệt trên Slack, dựa trên phiên bản chính sách nào và tiền lệ nào*.

**ContextOps / AgentRoom** được thiết kế như một **System of Action** độc lập nằm giữa các AI Agent (chạy trên LLM hoặc framework bất kỳ) và các hệ thống lõi doanh nghiệp (Zendesk/Linear, Stripe, PostgreSQL nội bộ, Slack). Mọi hành động đều đi qua một **Shadow Interceptor Proxy**, một **Durable Execution Plane**, và hội tụ về lõi duy nhất là **Unified Decision & Context Graph**.

### 1.2. Nguyên tắc Clean Architecture / DDD

Hệ thống phân lớp nghiêm ngặt để tách nghiệp vụ khỏi hạ tầng và cho phép thay thế thư viện mà không sửa lõi:

| Lớp kiến trúc | Trách nhiệm | Ràng buộc phụ thuộc |
| :--- | :--- | :--- |
| **Domain Layer** | Entities, Value Objects, Risk-Tier Policies (`T0–T3`), Decision Trace invariants, Domain Events | Không phụ thuộc framework, DB, HTTP hay SDK LLM |
| **Application Layer** | Use cases (ReplayBatch, SubmitProposedAction, ResolveCheckpoint, PromotePrecedent, TripCircuitBreaker), Ports (interfaces) | Chỉ phụ thuộc Domain Layer |
| **Adapters / Infrastructure** | PostgreSQL + `pgvector`, Temporal/DBOS, OPA/Cedar, MCP/API connectors (Zendesk, Linear, Stripe, Slack), OTel/Langfuse exporter | Hiện thực hóa Ports từ Application Layer |
| **Delivery Layer** | Next.js Multiplayer UI (Yjs/WebSockets), REST/gRPC API, MCP Proxy Endpoint, Webhook Ingress | Điều phối input/output tới Application Use Cases |

### 1.3. Sơ đồ Kiến trúc Tổng thể

```mermaid
flowchart LR
  subgraph Ext["Hệ thống Ngoài & Tác tử"]
    AG["AI Agents (LangGraph / CrewAI / Custom)"]
    ZD["Zendesk / Linear (Tickets)"]
    ST["Stripe (Billing & Refunds)"]
    PGEXT["Postgres Nội bộ (Account & SLA)"]
    SL["Slack (Thread & Escalation)"]
  end

  subgraph Edge["Lớp Chặn & Điều phối Bảo mật"]
    SIP["Shadow Interceptor Proxy (MCP / API Bus)"]
    POL["Policy Engine (OPA / Cedar)"]
    BRK["Circuit Breaker & Cost Guardrail"]
  end

  subgraph Core["Lõi Dữ liệu Sống"]
    DCG["Core Unified Decision & Context Graph (Postgres + pgvector + Append-Only Events)"]
    SNP["Snapshot & Artifact Store (S3 / MinIO)"]
  end

  subgraph Mods["5 Module Composable (Tương tác 2 chiều)"]
    M1["M1: Action-Schema & Risk-Tier Registry"]
    M2["M2: Shadow-Mode Staging & Replay Lab"]
    M3["M3: Multiplayer Command Inbox (Durable Checkpoints)"]
    M4["M4: Living Context Graph & Precedent Engine"]
    M5["M5: Audit Vault & Outcome ROI Ledger"]
  end

  subgraph UI["Giao diện Vận hành Realtime"]
    WEB["AgentRoom Web Workspace (Next.js + Yjs)"]
  end

  AG --> SIP
  ZD <--> SIP
  ST <--> SIP
  PGEXT <--> SIP
  SL <--> SIP

  SIP <--> POL
  SIP <--> BRK
  SIP <--> SNP

  M1 <--> POL
  M1 <--> DCG
  M2 <--> SIP
  M2 <--> SNP
  M2 <--> DCG
  M3 <--> DCG
  M3 <--> SL
  M4 <--> DCG
  M5 <--> DCG
  M5 <--> BRK

  M2 <--> WEB
  M3 <--> WEB
  M4 <--> WEB
  M5 <--> WEB
  M1 <--> WEB
```

**Đọc nhanh luồng tương tác:**
- Không có bất kỳ AI Agent nào được cấp credential gốc của Stripe, Zendesk hay Postgres. Mọi lời gọi tool đi qua **Shadow Interceptor Proxy (SIP)**.
- **M1** cung cấp schema, risk tier và policy contract cho **POL** và **SIP**.
- **M2** phát lại các snapshot lịch sử qua **SIP** ở chế độ `shadow` (chặn hoàn toàn lệnh ghi thật) và ghi kết quả so sánh vào **DCG**.
- **M3** tạm dừng (*durable pause*) các tác vụ vượt ngưỡng rủi ro, mở phòng cộng tác multiplayer trên **WEB** và đồng bộ thông báo Slack để người vận hành duyệt/sửa trước khi phát lệnh thật.
- **M4** lắng nghe mọi **HumanOverride** và **DecisionTrace** từ **M3** để kết tinh tiền lệ (*precedent*), cung cấp ngữ cảnh truy hồi và sinh ngược bộ regression eval cho **M2**.
- **M5** đọc liên tục dữ liệu chi phí, vi phạm guardrail và kết quả nghiệp vụ thực tế (*OutcomeRecord*) từ **DCG** để kích hoạt **BRK**, xuất hồ sơ kiểm toán bất biến và tính toán ROI thực chứng.

---

## 2. Thiết kế Lõi Đồ thị Sống (Canonical Decision & Context Graph Schema)

Đồ thị được thiết kế theo mô hình **Property Graph trên nền PostgreSQL** (tránh vận hành đồng thời nhiều DB phức tạp ở giai đoạn MVP/mid-scale) kết hợp **nhật ký sự kiện append-only** (`decision_events`) và vector embedding (`pgvector`) để truy hồi tiền lệ theo ngữ nghĩa.

### 2.1. Danh sách Node Types Chuẩn (Canonical Nodes)

| Node Type | Vai trò nghiệp vụ | Thuộc tính cốt lõi | Tính bất biến |
| :--- | :--- | :--- | :--- |
| `Entity` | Đối tượng nghiệp vụ đa hệ thống đã hợp nhất danh tính (*identity resolution*): Customer, Subscription, Invoice, Ticket, RefundCase, SlackThread | `id`, `tenant_id`, `entity_kind`, `external_refs` (map hệ thống → ID ngoài), `attributes_jsonb`, `snapshot_ver` | Mutable qua phiên bản (`entity_snapshots` giữ lịch sử theo thời gian) |
| `PolicyVersion` | Phiên bản chính sách nghiệp vụ & ngưỡng rủi ro (vd: `refund_policy_v2.4`, giới hạn `500 USD`, điều kiện SLA tier) | `id`, `policy_key`, `version_num`, `rego_or_cedar_uri`, `content_sha256`, `effective_from`, `effective_to`, `status` | **Immutable** sau khi `published` |
| `AgentRun` | Một lượt thực thi tác tử từ trigger tới hoàn tất/hủy/pause (chế độ `shadow` hoặc `live` hoặc `fork_replay`) | `id`, `parent_run_id`, `agent_name`, `model_id`, `mode`, `status`, `tokens_in`, `tokens_out`, `cost_usd`, `started_at`, `ended_at` | Append-update trạng thái qua event log |
| `TrajectoryCheckpoint` | Điểm dừng xác định (*deterministic checkpoint*) lưu trạng thái workflow, read-cache hash và cursor để time-travel fork hoặc durable resume | `id`, `run_id`, `step_seq`, `state_hash`, `snapshot_blob_uri`, `rng_seed`, `frozen_clock_iso`, `resume_signal_key` | **Immutable** |
| `ProposedAction` | Ý định hành động do agent đề xuất qua MCP/API Bus trước khi thực thi thật hoặc giả lập | `id`, `run_id`, `checkpoint_id`, `action_schema_key`, `risk_tier` (`T0`–`T3`), `args_redacted_jsonb`, `idempotency_key`, `execution_status`, `simulated_diff_jsonb` | Append-update `execution_status` qua event |
| `HumanOverride` | Quyết định/chỉnh sửa của người vận hành trong Multiplayer Inbox (duyệt, sửa tham số, từ chối, nâng cấp leo thang) | `id`, `proposed_action_id`, `actor_id`, `actor_role`, `override_kind`, `before_args_jsonb`, `after_args_jsonb`, `reason_code`, `rationale_text`, `co_reviewers` | **Immutable** |
| `DecisionTrace` / `Precedent` | Bản ghi dấu vết quyết định hợp nhất: nối ngữ cảnh đầu vào + phiên bản chính sách + tiền lệ viện dẫn + quyết định cuối + điều kiện tái sử dụng | `id`, `tenant_id`, `trace_kind` (`case_decision` / `promoted_precedent`), `policy_version_id`, `exception_tags`, `summary_text`, `embedding` (`vector`), `precedent_status` (`candidate`/`active`/`superseded`/`revoked`), `signature_hash` | **Immutable** (thay đổi trạng thái qua edge `SUPERSEDES` & event) |
| `OutcomeRecord` | Kết quả nghiệp vụ quan sát được sau T+7 / T+30 / T+90 (giữ chân khách, chargeback, mở lại ticket, tiết kiệm chi phí, kết quả eval) | `id`, `decision_trace_id`, `window_days`, `outcome_status`, `revenue_impact_usd`, `cost_saved_usd`, `csat_delta`, `dispute_flag`, `evidence_ref` | Append-only theo từng mốc đo |

### 2.2. Danh sách Edge Types (Quan hệ Có hướng)

| Edge Type | Từ Node (`src`) | Tới Node (`dst`) | Cardinality | Ngữ nghĩa & Ứng dụng |
| :--- | :--- | :--- | :--- | :--- |
| `INVOLVES_ENTITY` | `AgentRun` / `DecisionTrace` | `Entity` | `N:M` | Gắn lượt chạy & quyết định vào đúng hồ sơ khách hàng, hóa đơn, ticket xuyên hệ thống |
| `GOVERNED_BY` | `AgentRun` / `ProposedAction` / `DecisionTrace` | `PolicyVersion` | `N:1` | Đảm bảo khả năng kiểm toán: quyết định này chạy theo phiên bản chính sách nào |
| `HAS_CHECKPOINT` | `AgentRun` | `TrajectoryCheckpoint` | `1:N` | Sắp thứ tự tuyến tính `step_seq` để tua lại (*time-travel*) và khôi phục bền vững |
| `FORKED_FROM` | `AgentRun` (`fork_replay`) | `TrajectoryCheckpoint` | `N:1` | Liên kết nhánh thử nghiệm policy/model mới với đúng bước rẽ nhánh lịch sử |
| `PROPOSES` | `TrajectoryCheckpoint` | `ProposedAction` | `1:N` | Agent tại bước `k` đã đề xuất hành động cụ thể nào |
| `OVERRIDDEN_BY` | `ProposedAction` | `HumanOverride` | `1:N` | Lưu lịch sử thảo luận/duyệt đơn hoặc quorum đa người cho hành động rủi ro cao |
| `CITED_PRECEDENT` | `DecisionTrace` (`case_decision`) | `DecisionTrace` (`promoted_precedent`) | `N:M` | Truy xuất *vì sao* ngoại lệ mới được xử lý giống ca tiền lệ trước (kèm điểm similarity) |
| `CRYSTALLIZED_INTO` | `HumanOverride` | `DecisionTrace` | `1:1` | Chuyển hóa lý do chỉnh sửa của con người thành dấu vết quyết định bất biến |
| `SUPERSEDES` | `DecisionTrace` / `PolicyVersion` | `DecisionTrace` / `PolicyVersion` | `N:1` | Vô hiệu hóa tiền lệ cũ khi chính sách mới ban hành mà không xóa lịch sử |
| `RESULTED_IN` | `DecisionTrace` | `OutcomeRecord` | `1:N` | Khép vòng ROI Ledger: gắn từng quyết định ngoại lệ với kết quả tài chính thực tế |
| `SPAWNED_EVAL` | `DecisionTrace` / `HumanOverride` | `EvalCase` (ref trong `graph_edges.meta`) | `1:1` | Biến mọi ngoại lệ/sửa sai thực tế thành ca regression test tự động cho M2 |

### 2.3. Sơ đồ Thực thể — Quan hệ (ER Diagram)

```mermaid
erDiagram
  ENTITIES ||--o{ GRAPH_EDGES : participates
  POLICY_VERSIONS ||--o{ AGENT_RUNS : governs
  AGENT_RUNS ||--o{ TRAJECTORY_CHECKPOINTS : contains
  AGENT_RUNS ||--o{ PROPOSED_ACTIONS : emits
  PROPOSED_ACTIONS ||--o{ HUMAN_OVERRIDES : resolved_by
  HUMAN_OVERRIDES ||--|| DECISION_TRACES : crystallizes
  POLICY_VERSIONS ||--o{ DECISION_TRACES : anchors
  DECISION_TRACES ||--o{ OUTCOME_RECORDS : measured_by
  DECISION_TRACES ||--o{ GRAPH_EDGES : links_precedents
  DECISION_EVENTS }o--|| AGENT_RUNS : audits
```

### 2.4. Thiết kế Tầng Lưu trữ Thực tế (PostgreSQL 16+ + `pgvector` + JSONB)

Chiến lược lưu trữ tuân theo nguyên tắc **Hybrid Relational-Graph + Append-Only Event Store**:
- **Quan hệ có ràng buộc khóa ngoại** cho lõi thực thi ( đảm bảo tính toàn vẹn ACID cho idempotency, quorum phê duyệt và cost ledger).
- **Bảng cạnh đồ thị chung** (`graph_edges`) cho phép duyệt quan hệ đa hệ thống linh hoạt bằng recursive CTE ở quy mô MVP/Mid-market mà không cần thêm Neo4j.
- **`pgvector` (HNSW index)** cho tìm kiếm tiền lệ ngữ nghĩa theo `tenant_id` (lọc metadata chính sách + độ tương đồng cosine).
- **`decision_events` Append-Only có chuỗi băm (`prev_event_hash` → `event_hash`)** chống sửa/xóa ngầm ở cấp độ database trigger (đáp ứng nền tảng SOC 2 / ISO 42001 / EU AI Act).
- **Temporal State Persistence**: Trạng thái chạy dài hạn (sleep chờ người duyệt nhiều giờ/nhiều ngày) nằm trong bảng state của durable runner (Temporal/DBOS), chỉ lưu con trỏ `workflow_id` và `checkpoint_id` trong đồ thị.

#### SQL DDL Cốt lõi

```sql
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Canonical Cross-System Entities
CREATE TABLE entities (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL,
    entity_kind     TEXT NOT NULL, -- 'customer' | 'ticket' | 'invoice' | 'subscription' | 'slack_thread'
    canonical_key   TEXT NOT NULL,
    external_refs   JSONB NOT NULL DEFAULT '{}'::jsonb, -- {"zendesk": "ZD-912", "stripe": "cus_88"}
    attributes      JSONB NOT NULL DEFAULT '{}'::jsonb,
    snapshot_ver    INTEGER NOT NULL DEFAULT 1,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, entity_kind, canonical_key)
);
CREATE INDEX idx_entities_ext_refs ON entities USING GIN (external_refs);

-- 2. Versioned Policies (Immutable once published)
CREATE TABLE policy_versions (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL,
    policy_key      TEXT NOT NULL,
    version_num     INTEGER NOT NULL,
    engine          TEXT NOT NULL CHECK (engine IN ('opa_rego', 'cedar', 'json_rule')),
    content_body    TEXT NOT NULL,
    content_sha256  TEXT NOT NULL,
    status          TEXT NOT NULL CHECK (status IN ('draft', 'published', 'deprecated')),
    effective_from  TIMESTAMPTZ NOT NULL,
    effective_to    TIMESTAMPTZ,
    created_by      TEXT NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, policy_key, version_num)
);

-- 3. Agent Runs & Trajectory Checkpoints
CREATE TABLE agent_runs (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id           UUID NOT NULL,
    workflow_id         TEXT NOT NULL,
    parent_checkpoint   UUID,
    policy_version_id   UUID NOT NULL REFERENCES policy_versions(id),
    agent_name          TEXT NOT NULL,
    model_id            TEXT NOT NULL,
    mode                TEXT NOT NULL CHECK (mode IN ('live', 'shadow', 'fork_replay')),
    status              TEXT NOT NULL CHECK (status IN (
                            'running', 'paused_human', 'completed',
                            'blocked_policy', 'tripped_breaker', 'failed'
                        )),
    tokens_in           INTEGER NOT NULL DEFAULT 0,
    tokens_out          INTEGER NOT NULL DEFAULT 0,
    cost_usd            NUMERIC(12, 6) NOT NULL DEFAULT 0,
    started_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    ended_at            TIMESTAMPTZ
);
CREATE INDEX idx_runs_tenant_mode ON agent_runs (tenant_id, mode, started_at DESC);

CREATE TABLE trajectory_checkpoints (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id           UUID NOT NULL,
    run_id              UUID NOT NULL REFERENCES agent_runs(id),
    step_seq            INTEGER NOT NULL,
    state_hash          TEXT NOT NULL,
    snapshot_blob_uri   TEXT NOT NULL, -- S3/MinIO content-addressed blob
    frozen_clock_iso    TIMESTAMPTZ NOT NULL,
    rng_seed            TEXT NOT NULL,
    resume_signal_key   TEXT,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (run_id, step_seq)
);

-- 4. Proposed Actions with Deterministic Idempotency
CREATE TABLE proposed_actions (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id           UUID NOT NULL,
    run_id              UUID NOT NULL REFERENCES agent_runs(id),
    checkpoint_id       UUID NOT NULL REFERENCES trajectory_checkpoints(id),
    action_schema_key   TEXT NOT NULL, -- e.g. 'stripe.create_refund.v1'
    risk_tier           TEXT NOT NULL CHECK (risk_tier IN ('T0', 'T1', 'T2', 'T3')),
    args_redacted       JSONB NOT NULL,
    simulated_diff      JSONB,         -- populated in shadow/fork mode
    idempotency_key     TEXT NOT NULL,
    execution_status    TEXT NOT NULL CHECK (execution_status IN (
                            'simulated', 'awaiting_approval', 'approved_executing',
                            'executed', 'rejected', 'compensated', 'blocked'
                        )),
    external_receipt    JSONB,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, idempotency_key)
);
CREATE INDEX idx_actions_queue ON proposed_actions (tenant_id, execution_status, risk_tier);

-- 5. Human Overrides (Immutable)
CREATE TABLE human_overrides (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id           UUID NOT NULL,
    proposed_action_id  UUID NOT NULL REFERENCES proposed_actions(id),
    actor_id            TEXT NOT NULL,
    actor_role          TEXT NOT NULL,
    override_kind       TEXT NOT NULL CHECK (override_kind IN ('approve', 'approve_with_edit', 'reject', 'escalate')),
    before_args         JSONB NOT NULL,
    after_args          JSONB NOT NULL,
    reason_code         TEXT NOT NULL,
    rationale_text      TEXT NOT NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 6. Decision Traces & Reusable Precedents (Immutable + pgvector)
CREATE TABLE decision_traces (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id           UUID NOT NULL,
    run_id              UUID NOT NULL REFERENCES agent_runs(id),
    policy_version_id   UUID NOT NULL REFERENCES policy_versions(id),
    override_id         UUID REFERENCES human_overrides(id),
    trace_kind          TEXT NOT NULL CHECK (trace_kind IN ('case_decision', 'promoted_precedent')),
    precedent_status    TEXT NOT NULL CHECK (precedent_status IN ('candidate', 'active', 'superseded', 'revoked')),
    exception_tags      TEXT[] NOT NULL DEFAULT '{}',
    summary_text        TEXT NOT NULL,
    context_digest      JSONB NOT NULL,
    embedding           vector(1536),
    signature_hash      TEXT NOT NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_traces_embedding ON decision_traces
    USING hnsw (embedding vector_cosine_ops) WITH (m = 16, ef_construction = 64);
CREATE INDEX idx_traces_tags ON decision_traces USING GIN (exception_tags);

-- 7. Outcome Records (ROI Attribution)
CREATE TABLE outcome_records (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id           UUID NOT NULL,
    decision_trace_id   UUID NOT NULL REFERENCES decision_traces(id),
    window_days         INTEGER NOT NULL CHECK (window_days IN (7, 30, 90)),
    outcome_status      TEXT NOT NULL CHECK (outcome_status IN ('positive', 'neutral', 'negative', 'disputed')),
    revenue_impact_usd  NUMERIC(12, 2) NOT NULL DEFAULT 0,
    cost_saved_usd      NUMERIC(12, 2) NOT NULL DEFAULT 0,
    dispute_flag        BOOLEAN NOT NULL DEFAULT false,
    evidence_ref        JSONB NOT NULL DEFAULT '{}'::jsonb,
    recorded_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 8. Directed Graph Edges
CREATE TABLE graph_edges (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL,
    src_type        TEXT NOT NULL,
    src_id          UUID NOT NULL,
    edge_type       TEXT NOT NULL,
    dst_type        TEXT NOT NULL,
    dst_id          UUID NOT NULL,
    meta            JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, src_type, src_id, edge_type, dst_type, dst_id)
);
CREATE INDEX idx_edges_src ON graph_edges (tenant_id, src_type, src_id, edge_type);
CREATE INDEX idx_edges_dst ON graph_edges (tenant_id, dst_type, dst_id, edge_type);

-- 9. Immutable Append-Only Event Log (Hash-Chained)
CREATE TABLE decision_events (
    event_seq       BIGSERIAL PRIMARY KEY,
    event_id        UUID NOT NULL UNIQUE DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL,
    aggregate_type  TEXT NOT NULL,
    aggregate_id    UUID NOT NULL,
    event_type      TEXT NOT NULL,
    payload         JSONB NOT NULL,
    actor_ref       TEXT NOT NULL,
    prev_event_hash TEXT NOT NULL,
    event_hash      TEXT NOT NULL,
    occurred_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION forbid_event_mutation()
RETURNS TRIGGER AS '
BEGIN
    RAISE EXCEPTION ''decision_events is append-only and immutable'';
END;
' LANGUAGE plpgsql;

CREATE TRIGGER trg_decision_events_immutable
BEFORE UPDATE OR DELETE ON decision_events
FOR EACH ROW EXECUTE FUNCTION forbid_event_mutation();
```

> **Lưu ý hiệu năng & bảo mật:** Toàn bộ bảng trên bật **Row-Level Security (RLS)** theo `tenant_id` (`current_setting('app.tenant_id')::uuid`). Trường `args_redacted` và `summary_text` đã qua lớp PII redaction trước khi lưu; giá trị gốc nhạy cảm nằm tách biệt trong encrypted vault (mục 5).

#### TypeScript Domain Interfaces Cốt lõi

```typescript
export type Brand<T, Name extends string> = T & { readonly __brand: Name };
export type TenantId = Brand<string, 'TenantId'>;
export type RunId = Brand<string, 'RunId'>;
export type CheckpointId = Brand<string, 'CheckpointId'>;
export type ActionId = Brand<string, 'ActionId'>;
export type TraceId = Brand<string, 'TraceId'>;

export type RiskTier = 'T0' | 'T1' | 'T2' | 'T3';
// T0: Read-only / safe enrich
// T1: Low-risk reversible write (draft note, tag ticket)
// T2: High-impact financial/customer action (refund <= cap, credit, SLA reset)
// T3: Critical / irreversible / policy-exception action (quorum approval required)

export type ExecutionMode = 'live' | 'shadow' | 'fork_replay';

export interface ExternalRefMap {
  readonly zendesk?: string;
  readonly linear?: string;
  readonly stripe?: string;
  readonly postgres?: string;
  readonly slack?: string;
}

export interface ProposedActionRecord {
  readonly id: ActionId;
  readonly tenantId: TenantId;
  readonly runId: RunId;
  readonly checkpointId: CheckpointId;
  readonly actionSchemaKey: string; // e.g. 'stripe.create_refund.v1'
  readonly riskTier: RiskTier;
  readonly idempotencyKey: string;
  readonly argsRedacted: Record<string, unknown>;
  readonly simulatedDiff?: {
    readonly targetSystem: 'stripe' | 'zendesk' | 'linear' | 'postgres' | 'slack';
    readonly operation: 'create' | 'update' | 'delete';
    readonly beforeState: Record<string, unknown>;
    readonly afterState: Record<string, unknown>;
    readonly sideEffectsBlocked: true;
  };
  readonly executionStatus:
    | 'simulated'
    | 'awaiting_approval'
    | 'approved_executing'
    | 'executed'
    | 'rejected'
    | 'compensated'
    | 'blocked';
}

export interface HumanOverrideDecision {
  readonly actionId: ActionId;
  readonly actorId: string;
  readonly actorRole: 'ops_agent' | 'support_lead' | 'finops_approver' | 'admin';
  readonly overrideKind: 'approve' | 'approve_with_edit' | 'reject' | 'escalate';
  readonly beforeArgs: Record<string, unknown>;
  readonly afterArgs: Record<string, unknown>;
  readonly reasonCode: string;
  readonly rationaleText: string;
}

export interface DecisionTraceNode {
  readonly id: TraceId;
  readonly tenantId: TenantId;
  readonly policyVersionId: string;
  readonly traceKind: 'case_decision' | 'promoted_precedent';
  readonly precedentStatus: 'candidate' | 'active' | 'superseded' | 'revoked';
  readonly exceptionTags: readonly string[];
  readonly summaryText: string;
  readonly citedPrecedentIds: readonly TraceId[];
  readonly signatureHash: string;
}
```

---

## 3. Đặc tả 5 Module Composable & Cơ chế Kết hợp Chéo (Cross-Module Flywheel)

### 3.1. Vòng lặp Cộng hưởng Chéo (Cross-Module Flywheel)

```mermaid
flowchart LR
  M1["M1: Action-Schema & Risk-Tier Registry"] -->|Cap schema + risk policy| M2["M2: Shadow-Mode Staging & Replay Lab"]
  M2 -->|Ca ngoai le / diff rui ro| M3["M3: Multiplayer Command Inbox"]
  M3 -->|HumanOverride + Ly do duyet| M4["M4: Living Context Graph & Precedent Engine"]
  M4 -->|Regression Eval tu ca thuc te| M2
  M4 -->|Precedent context khi chay moi| M3
  M4 -->|Decision Trace + Policy Link| M5["M5: Circuit Breakers, Audit Vault & ROI Ledger"]
  M5 -->|Cap nhat nguong & ha bac T3->T1| M1
  M5 -->|Tripped alert & chi phi anomaly| M3
```

Mỗi module đứng riêng vẫn có giá trị rõ rệt, nhưng khi ghép qua **Core Decision & Context Graph** tạo thành *flywheel*: càng nhiều ngoại lệ được con người xử lý trong **M3**, **M4** càng giàu tiền lệ và tự động sinh regression test cho **M2**, giúp **M5** đo được ROI thực và mở dần tự động hóa có kiểm soát ở **M1**.

### 3.2. Đặc tả Chi tiết Từng Module

#### Module 1: Action-Schema & Risk-Tier Registry (MCP/API Bus)
- **Trách nhiệm:** Danh mục tập trung mọi tool/action mà agent được phép gọi (MCP tools & REST adapters), ràng buộc JSON Schema/Zod nghiêm ngặt, phân loại Risk Tier (`T0–T3`), ánh xạ sang phiên bản policy OPA/Cedar và cấu hình bù trừ (*compensating action*).
- **Input:** Định nghĩa MCP tool spec, OpenAPI schema, bản thảo chính sách (ngưỡng số tiền, loại khách hàng, hạn mức ngày).
- **Output:** Hợp đồng thực thi đã ký (`ActionContract`), rule OPA/Cedar đã biên dịch, cấu hình proxy routing & credential scope.
- **Domain Events:**
  - *Phát ra:* `ActionSchemaRegistered`, `RiskTierUpdated`, `PolicyVersionPublished`, `PolicyDeprecated`.
  - *Lắng nghe:* `PrecedentPromoted` (từ M4 — gợi ý nới/siết ngưỡng), `BreakerTripped` (từ M5 — tạm khóa action schema lỗi).

#### Module 2: Shadow-Mode Staging & Time-Travel Fork/Replay Lab
- **Trách nhiệm:** Cho phép chạy thử agent/prompt/model/policy mới trên **dữ liệu lịch sử thật** (ví dụ: 200 ticket Zendesk/Linear + giao dịch Stripe đã snapshot) mà **chặn 100% side-effect ghi thật**. Hỗ trợ **Time-Travel Fork** từ bất kỳ `TrajectoryCheckpoint` nào để so sánh A/B hành vi, độ lệch tiền tệ, tỷ lệ vi phạm policy và chi phí token giữa hai phiên bản.
- **Input:** Tập ca lịch sử / Regression Eval Suite (từ M4), `AgentVersion` & `PolicyVersion` ứng viên, `TrajectoryCheckpoint` gốc.
- **Output:** Báo cáo diff hành động (`simulated_diff`), ma trận đồng thuận người–agent (*Human-Agent Agreement Rate*), dự phóng chi phí USD/1.000 ca, danh sách ca có rủi ro tài chính cao nhất cần review.
- **Domain Events:**
  - *Phát ra:* `ShadowBatchStarted`, `ShadowActionSimulated`, `ForkDivergenceDetected`, `ShadowReportCompleted`.
  - *Lắng nghe:* `RegressionEvalGenerated` (từ M4), `PolicyVersionPublished` (từ M1).

#### Module 3: Multiplayer Human-Agent Command Inbox (Durable Checkpoints)
- **Trách nhiệm:** Hộp thư vận hành realtime cho Support Lead, Ops và FinOps cộng tác trực tiếp trên các ca ngoại lệ đang tạm dừng (*durable pause*). Hiển thị ngữ cảnh đã tổng hợp từ đa hệ thống (ticket + hóa đơn + lịch sử SLA + tiền lệ tương tự từ M4 + diff giả lập từ M2), hỗ trợ bình luận/presence đa người (Yjs/WebSockets), chỉnh sửa tham số hành động (ví dụ: sửa mức hoàn tiền từ 100% xuống 50% tín dụng + gia hạn SLA), và duyệt theo quorum với hành động `T3`. Tích hợp 2 chiều với Slack (deep link + action card).
- **Input:** `ProposedAction` có trạng thái `awaiting_approval`, gợi ý tiền lệ từ M4, tương tác người dùng (edit, comment, approve/reject, mention).
- **Output:** `HumanOverride` đã ký, tín hiệu `ResumeWorkflow` gửi về durable runner để tiếp tục hoặc hủy hành động thật.
- **Domain Events:**
  - *Phát ra:* `CheckpointEscalated`, `HumanOverrideRecorded`, `QuorumApproved`, `ActionExecutionDispatched`, `ActionCompensated`.
  - *Lắng nghe:* `PrecedentMatched` (từ M4), `BreakerTripped` (từ M5 — tự động đóng băng queue rủi ro).

#### Module 4: Living Context Graph & Auto-Precedent Engine
- **Trách nhiệm:** Lắng nghe mọi `HumanOverride` và `DecisionTrace`, rút trích các *ngoại lệ lặp lại* (clustering trên `pgvector` + `exception_tags`), đề xuất thăng cấp thành **Precedent** có cấu trúc (điều kiện áp dụng, giới hạn số tiền, người bảo chứng, ngày hết hạn) và tự động sinh **Regression Eval Case** đẩy ngược về M2. Cung cấp API truy hồi ngữ cảnh đa bước (*multi-hop context pack*) cho agent trước khi ra quyết định mới.
- **Input:** `HumanOverride`, `DecisionTrace`, cập nhật `Entity` từ webhook Zendesk/Stripe/Postgres, `PolicyVersion` mới.
- **Output:** `Precedent` được duyệt (`active`), cảnh báo mâu thuẫn tiền lệ vs chính sách mới (`PrecedentConflict`), bộ `EvalCase` mới cho M2, gói ngữ cảnh truy hồi top-k cho agent.
- **Domain Events:**
  - *Phát ra:* `DecisionTraceCrystallized`, `PrecedentCandidateProposed`, `PrecedentPromoted`, `PrecedentSuperseded`, `RegressionEvalGenerated`.
  - *Lắng nghe:* `HumanOverrideRecorded` (từ M3), `OutcomeRecorded` (từ M5 — hạ bậc tiền lệ dẫn tới dispute/chargeback), `PolicyVersionPublished` (từ M1).

#### Module 5: Runtime Circuit Breakers, Audit Vault & Outcome-Based ROI Ledger
- **Trách nhiệm:** (1) Bảo vệ runtime bằng bộ ngắt mạch theo chi phí token/USD, vòng lặp tool bất thường và tỷ lệ override đột biến; (2) Lưu trữ hồ sơ kiểm toán bất biến có chữ ký chuỗi băm phục vụ SOC 2, ISO/IEC 42001 và EU AI Act; (3) Theo dõi kết quả nghiệp vụ thực sau T+7/T+30/T+90 để đối chiếu lợi ích ròng (*ROI ròng = chi phí tiết kiệm + doanh thu giữ được − chi phí hoàn tiền/ngoại lệ − chi phí token/nhân sự*).
- **Input:** Toàn bộ luồng `decision_events`, chi phí model từ AI Gateway, webhook kết quả thực tế (Stripe dispute/churn, Zendesk reopen/CSAT).
- **Output:** Quyết định ngắt mạch (`BreakerTripped`), gói bằng chứng kiểm toán ký số (`AuditEvidenceBundle`), bảng điều khiển ROI theo quy trình và phiên bản agent.
- **Domain Events:**
  - *Phát ra:* `BreakerTripped`, `BudgetThresholdWarning`, `OutcomeRecorded`, `AuditBundleExported`.
  - *Lắng nghe:* Toàn bộ domain events từ M1–M4 thông qua append-only bus.

### 3.3. Đặc tả Chuyên sâu: Durable Execution & Shadow Interceptor Proxy

Đây là hạt nhân kỹ thuật đảm bảo an toàn khi cho agent chạm vào nghiệp vụ thật:

#### (a) Chặn Side-Effect Ghi dữ liệu Thật ở Chế độ Shadow
Mọi yêu cầu HTTP/MCP đi ra ngoài từ agent đều mang header nội bộ ký ngắn hạn gồm `X-Run-Mode` (`shadow | fork_replay | live`), `X-Run-Id`, `X-Step-Seq` và `X-Idempotency-Key`.
- **Với thao tác `READ` (`T0`):**
  - Ở `live`: Proxy chuyển tiếp qua adapter bằng credential tạm thời, ghi nhận payload chuẩn hóa (sau PII vaulting) vào S3/MinIO làm snapshot content-addressed.
  - Ở `shadow` / `fork_replay`: Proxy đọc trực tiếp từ **pinned snapshot** ứng với ca lịch sử đó (chống trôi dữ liệu theo thời gian), nên kết quả hoàn toàn lặp lại được.
- **Với thao tác `WRITE` (`T1–T3`):**
  - Ở `shadow` / `fork_replay`: **Hard-block ở tầng mạng của Interceptor Proxy** (token ghi thật thậm chí không được nạp vào worker pool chạy shadow — defense in depth). Proxy kiểm tra schema (M1) và policy (OPA/Cedar), tính `simulated_diff` bằng dry-run local state, ghi vào `proposed_actions` (`execution_status = 'simulated'`), và trả về một **synthetic write-receipt** có định dạng hệt Stripe/Zendesk để agent tiếp tục suy luận hết quy trình mà không biết mình đang bị giả lập.
  - Ở `live`: Proxy chỉ mở khóa khi policy trả `ALLOW` (hoặc có token chữ ký `QuorumApproved` từ M3 khớp với `idempotency_key` và `args_sha256`).

#### (b) Snapshot Xác định cho Time-Travel Fork/Replay
Để rẽ nhánh tại bước `k` với `PolicyVersion` mới hoặc model mới mà không bị lệch do dữ liệu ngoài thay đổi:
- Mỗi `TrajectoryCheckpoint` lưu một JSON manifest tham chiếu blob content-addressed (`sha256`):
  - `context_inputs`: toàn bộ phản hồi đọc từ công cụ đến bước `k`.
  - `frozen_clock_iso`: đồng hồ giả lập để đánh giá điều kiện SLA / thời hạn hoàn tiền 30 ngày chính xác như lúc xảy ra.
  - `prompt_sha256`, `model_id`, `temperature`, `rng_seed`.
  - `policy_version_id` và `precedent_ids` đang hoạt động tại thời điểm đó.
- Khi người vận hành bấm **Fork from Step k**, hệ thống khởi tạo `AgentRun` mới (`mode = 'fork_replay'`, `parent_checkpoint = k`), nạp cache đọc cho các bước `0..k-1` từ manifest (chi phí 0 token, 0 network call), rồi chỉ chạy lại từ bước `k` trở đi với tham số mới.

#### (c) Pause / Resume Chờ Duyệt Người (Không Treo Worker, Không Tốn Token)
Sử dụng mô hình **Durable Execution (Temporal Signals hoặc DBOS checkpointing)**:
1. Agent đề xuất `stripe.create_refund.v1` với số tiền `1.200 USD` (vượt ngưỡng tự động `250 USD` theo policy `refund_policy_v2.4`).
2. Policy Engine trả `REQUIRE_HUMAN_APPROVAL (tier=T3, quorum=2)`.
3. Workflow ghi `TrajectoryCheckpoint` vào Postgres + S3/MinIO, cập nhật `agent_runs.status = 'paused_human'`, phát sự kiện `CheckpointEscalated` sang M3 + Slack, rồi **nhả hoàn toàn compute worker & LLM connection** (`await workflow.condition(signal)`).
4. Trong suốt thời gian chờ người duyệt (có thể 3 phút hoặc 72 giờ), hệ thống tiêu **0 token và gần như 0 RAM/CPU**.
5. Khi đủ chữ ký duyệt trong AgentRoom (hoặc SLA hết hạn kích hoạt fallback escalate), M3 gửi signal `ResumeWorkflow` kèm payload `after_args` đã được phê duyệt. Workflow thức dậy đúng tại bước `k+1`, không chạy lại LLM nếu tham số chỉ chỉnh sửa đơn giản.

#### (d) Idempotency Keys & Cơ chế Bù trừ (Compensating Transactions)
- **Định dạng khóa idempotency xác định:**
  `idem_key = sha256(tenant_id + ":" + workflow_id + ":" + step_seq + ":" + action_schema_key + ":" + canonical_json(after_args))`
- **Bảo vệ hai lớp:** Ràng buộc `UNIQUE (tenant_id, idempotency_key)` tại bảng `proposed_actions` trước khi gọi ra ngoài, đồng thời truyền `Idempotency-Key` chuẩn tới Stripe và bảng deduplication cho Postgres/Zendesk.
- **Transactional Outbox & Saga Compensation:** Với luồng ghi nhiều hệ thống (ví dụ: hoàn tiền Stripe thành công nhưng cập nhật Zendesk/Postgres lỗi), worker tự động retry theo exponential backoff; nếu vượt số lần thử sẽ chạy hành động bù trừ đã khai báo ở M1 (hoặc tạo ca cảnh báo `T3` khẩn trong M3) thay vì để dữ liệu lệch âm thầm.

### 3.4. Sơ đồ Tuần tự End-to-End Xuyên suốt 5 Module

Kịch bản: Khách hàng B2B yêu cầu hoàn tiền ngoại lệ `1.200 USD` do sự cố downtime vượt SLA (ngoài hạn 30 ngày tiêu chuẩn).

```mermaid
sequenceDiagram
  autonumber
  participant ZD as Zendesk / Stripe / PG
  participant SIP as Shadow Interceptor (M1 + OPA)
  participant LAB as Replay Lab (M2)
  participant INB as Multiplayer Inbox (M3)
  participant GPH as Decision Graph & Precedent (M4)
  participant VLT as Audit Vault & ROI Ledger (M5)

  ZD->>SIP: Ticket #912 + context snapshot (read T0)
  SIP->>GPH: Truy hoi Entity hop nhat + Precedent tuong tu
  GPH-->>SIP: Match Precedent #P-14 (SLA outage credit 50%)
  SIP->>LAB: Check doi chieu tren Shadow Fork (policy v2.4)
  LAB-->>SIP: Simulated diff (hoan tien 1.200 USD vuot cap 250 USD)
  SIP->>VLT: Ghi su kien AgentRun + kiem tra token budget
  VLT-->>SIP: Budget OK (duoi nguong breaker)
  SIP->>INB: Tao ProposedAction T3 + Pause Durable Checkpoint
  Note over INB: Worker da nha slot (0 token khi cho duyet)
  INB->>INB: Support Lead + FinOps cung sua 1.200 USD -> 600 USD credit + ly do SLA
  INB->>GPH: HumanOverrideRecorded (approve_with_edit)
  GPH->>GPH: Ket tinh DecisionTrace bat bien + gan hash signature
  GPH->>LAB: Spawn Regression Eval Case tu ca #912
  INB->>SIP: Signal ResumeWorkflow (after_args + quorum token)
  SIP->>ZD: Thuc thi that voi Idempotency-Key (Stripe + Zendesk)
  ZD-->>SIP: External Receipt thanh cong
  SIP->>VLT: Append decision_events (hash-chained)
  Note over VLT: Sau T+30 ngay: khach gia han, khong dispute
  ZD->>VLT: Webhook OutcomeRecord (retention positive)
  VLT->>GPH: RESULTED_IN -> Nang do tin cay Precedent #P-14
  VLT->>INB: Cap nhat bang dieu khien ROI rong tren AgentRoom
```

---

## 4. Tech Stack Tối ưu theo Nguyên tắc Library-First

Thay vì tự xây lại những hạ tầng đã chín muồi, kiến trúc ưu tiên ghép nối các thư viện/dịch vụ chuẩn công nghiệp sau lớp Port/Adapter:

| Lớp chức năng | Lựa chọn Ưu tiên (Library-First) | Lý do chọn & Phương án thay thế | Chiến lược Build vs Adopt |
| :--- | :--- | :--- | :--- |
| **Web Workspace & Multiplayer Realtime** | **Next.js (App Router, TypeScript)** + **Yjs** (hoặc **Liveblocks** managed) + WebSockets | Đồng bộ con trỏ/comment/edit form không xung đột (CRDT) cho M3; dễ nhúng React Flow/Cytoscape để trực quan hóa Decision Graph | **Adopt** engine CRDT; **Build** UX Inbox, Diff Viewer & Graph Explorer |
| **Durable Execution Engine** | **Temporal** (production) / **DBOS** hoặc **Inngest** (MVP nhẹ trên Postgres) | Hỗ trợ native workflow sleep chờ duyệt dài ngày, Signal/Query, retry/backoff và lịch sử thực thi xác định | **Adopt** 100% engine |
| **Interceptor Proxy & Policy Engine** | **Node.js/TypeScript (Fastify)** hoặc **Go** + **OPA (Rego)** / **AWS Cedar** + **Zod** | Đánh giá chính sách nhanh (<5 ms cục bộ *(ước tính)*), tách biệt rule khỏi code prompt, dễ version-control | **Adopt** OPA/Cedar; **Build** Shadow Virtualization & Receipt synthesis |
| **Primary Storage & Vector Graph** | **PostgreSQL 16+** + **`pgvector`** + **Redis** + **S3 / MinIO** | Hợp nhất ACID + JSONB + graph edges + cosine search tiền lệ; Redis cho rate limit/cost counters realtime; S3/MinIO cho blob snapshot | **Adopt** 100% |
| **Observability & Tracing** | **OpenTelemetry SDK** + exporter tương thích **Langfuse** / **Arize Phoenix** | Không khóa nhà cung cấp; tái sử dụng hạ tầng trace kỹ thuật sẵn có của team dev khách hàng | **Adopt** chuẩn OTel; **Build** liên kết `trace_id` ↔ `DecisionTrace` |
| **AI Model Routing & Cost Guardrails** | **LiteLLM** (self-host) hoặc AI Gateway tương thích OpenAI API + bộ đếm token/USD trong Redis | Dễ chuyển đổi model theo bước (nhẹ/rẻ cho phân loại, mạnh cho ngoại lệ), fallback đa provider, áp trần chi phí cứng | **Adopt** gateway; **Build** anomaly loop breaker theo tool signature |
| **External Connectors (MCP/API Bus)** | **MCP TypeScript SDK** + official SDKs (Stripe, Zendesk, Linear, Slack Bolt) | Chuẩn hóa giao thức tool giữa agent và proxy theo ecosystem 2025–2026 | **Adopt** SDKs; **Build** lớp Risk-Tier metadata & shadow dry-run wrappers |

---

## 5. Kiến trúc Bảo mật, Phân quyền, Multi-tenancy & Kiểm soát Chi phí AI

### 5.1. Zero-Trust Credential Brokering
- AI Agent container/process **không bao giờ** giữ API key thật của Stripe, Zendesk, Linear, Postgres hay Slack.
- Agent chỉ nhận một **scoped ephemeral session token** (TTL ngắn, ví dụ 15 phút *(giả định)*) chỉ có quyền gọi đúng endpoint Shadow Interceptor Proxy tương ứng với `tenant_id` và `run_id`.
- Secret gốc được lưu trong **KMS / HashiCorp Vault / Cloud Secrets Manager** và chỉ được proxy bơm vào outbound request khi `execution_mode = 'live'` và policy OPA/Cedar trả `ALLOW` kèm chữ ký duyệt (nếu `T2/T3`).

### 5.2. PII Redaction & Tokenization Trước LLM
- Trước khi ngữ cảnh rời khỏi data-plane tới LLM bên ngoài, middleware quét và thay thế dữ liệu nhạy cảm (email, số điện thoại, số thẻ/IBAN, mã số thuế, địa chỉ) bằng token ổn định theo phiên (ví dụ `[EMAIL_TOK_01]`).
- Bảng ánh xạ token nằm trong encrypted vault ngắn hạn chỉ thuộc quyền truy cập của execution edge; do đó LLM vẫn suy luận chính xác trên cấu trúc thực thể mà không rò rỉ PII thô.
- Toàn bộ `args_redacted`, `summary_text` và `decision_events` lưu dạng đã redaction.

### 5.3. Phân quyền RBAC / ABAC theo Risk-Tier

| Risk Tier | Ví dụ Hành động | Quyền Thực thi Tự động | Quyền Phê duyệt / Override | Cơ chế Bảo vệ |
| :--- | :--- | :--- | :--- | :--- |
| **`T0` (Read-only)** | Đọc ticket, tra hóa đơn, truy hồi tiền lệ | Tự động qua Shadow/Live read snapshot | Admin cấu hình scope nguồn | Rate limit + PII tokenization |
| **`T1` (Reversible Write)** | Gắn tag ticket, tạo draft reply, ghi note nội bộ | Tự động nếu `confidence >= ngưỡng` & policy PASS | `ops_agent` trở lên | Rollback 1-click, idempotency |
| **`T2` (Material Action)** | Hoàn tiền dưới ngưỡng (vd <= 250 USD *(giả định)*), cấp credit SLA | Chỉ tự động khi có **Active Precedent** + policy PASS; ngược lại chuyển M3 | `support_lead` / `ops_manager` | Hard daily cap + Slack alert |
| **`T3` (Critical / Exception)** | Hoàn tiền lớn, miễn trừ điều khoản, xóa/sửa dữ liệu thanh toán | **Cấm tự động** | **Quorum >= 2** (`support_lead` + `finops_approver`), bật Separation of Duties | Chữ ký số gắn chặt `args_sha256` |

### 5.4. Multi-tenancy Isolation
- **Tầng logic:** Mọi bảng PostgreSQL bật **RLS** cưỡng bức theo `app.tenant_id`; namespace riêng trên Temporal, Redis key prefix và S3 bucket prefix.
- **Tầng mã hóa:** Envelope encryption theo tenant (DEK riêng mã hóa bởi KEK trên KMS), hỗ trợ xóa dữ liệu dứt điểm (*crypto-shredding*) khi khách hàng yêu cầu tuân thủ GDPR.
- **Tầng triển khai cho doanh nghiệp lớn:** Tùy chọn **Hybrid Data-Plane (BYOC/VPC)** hoặc **Self-Hosted** — toàn bộ dữ liệu PII, snapshot và execution proxy nằm hoàn toàn trong VPC khách hàng; control plane chỉ nhận metadata đã băm/ẩn danh (hoặc hoàn toàn tách rời khi yêu cầu *air-gapped*).

### 5.5. Token / USD Circuit Breakers & Chống Vòng lặp
Để xử lý trực tiếp rủi ro *"chi phí token mất kiểm soát"* mà Gartner cảnh báo:
- **Trần chi phí 3 tầng *(ngưỡng ví dụ, giả định cấu hình mặc định)*:** Theo từng `AgentRun` (vd `1.00 USD`), theo `tenant` mỗi giờ (vd `50 USD`), và theo ngày.
- **Loop / Thrash Detector:** Tính hash cặp `(action_schema_key, normalized_args)` trong cửa sổ trượt; nếu lặp lại >= 3 lần không làm thay đổi trạng thái, breaker ngắt lập tức và đẩy về M3 ở trạng thái `tripped_breaker`.
- **Auto-Downgrade / Policy Halt:** Khi đạt 80% ngân sách, gateway tự chuyển các bước phân loại sang model chi phí thấp hơn; khi đạt 100%, khóa nhánh tự động mới (`ALLOW` → `REQUIRE_HUMAN_APPROVAL`), bảo vệ doanh thu và tránh *runaway spend*.

### 5.6. Immutable Audit Vault (SOC 2 / ISO/IEC 42001 / EU AI Act Ready)
- Mọi chuyển trạng thái quan trọng được ghi vào `decision_events` append-only với chuỗi băm SHA-256 (`prev_event_hash` → `event_hash`).
- Export định kỳ sang **S3 Object Lock (WORM)** để đảm bảo không ai (kể cả admin hệ thống) sửa được lịch sử hồi tố.
- Một cú nhấp ở M5 xuất **Audit Evidence Bundle (JSON + PDF signed manifest)** chứa đầy đủ: dữ liệu đầu vào đã ẩn danh, phiên bản model & prompt hash, phiên bản policy `OPA/Cedar`, tiền lệ được viện dẫn, biên bản chỉnh sửa & chữ ký người duyệt, và kết quả thực tế. *Lưu ý: kiến trúc này hỗ trợ doanh nghiệp thu thập bằng chứng phục vụ tuân thủ SOC 2, ISO/IEC 42001 và EU AI Act; việc đạt chứng nhận pháp lý cuối cùng vẫn phụ thuộc quy trình kiểm toán độc lập của từng tổ chức.*

---

## 6. Lộ trình Tiến hóa Kiến trúc (MVP → Production Enterprise Scale)

| Khía cạnh | MVP Hackathon (Tuần 1–6) *(ước tính)* | Production Enterprise Scale | Thành phần Giữ nguyên (Không phải viết lại) |
| :--- | :--- | :--- | :--- |
| **Hình thái triển khai** | **Modular Monolith** đóng gói bằng `Docker Compose` trên 1 node/cloud VM (dễ chạy local & live demo 3 phút) | Micro-services tách Control-Plane / Data-Plane trên **Kubernetes (HA)** + tùy chọn VPC/Self-host | Toàn bộ ranh giới Clean Architecture / DDD & Domain Events |
| **Durable Execution** | DBOS trên Postgres hoặc Temporal single-container dev server | **Temporal Cloud / HA Cluster** đa AZ, separate task queues theo tenant tier | Giao diện workflow port, Signal `ResumeWorkflow`, idempotency key |
| **Storage & Analytics** | 1 cụm **PostgreSQL 16 + `pgvector`**, MinIO local, Redis single node | HA Postgres (primary/replica + PgBouncer + RLS), **S3 Object Lock (WORM)**, OLAP replica (**ClickHouse** hoặc **DuckDB/Parquet**) cho ROI analytics lớn | Canonical Graph DDL, `decision_events` hash-chain, `vector` schema |
| **Shadow Interceptor Proxy** | 1 process Fastify/TS chạy kèm mock/sandbox Zendesk, Linear, Stripe, Slack | **HA Proxy Fleet** sau Envoy/mTLS + Vault/KMS credential broker động | Hợp đồng MCP/API Bus, header `X-Run-Mode`, OPA/Cedar policies |
| **Realtime Multiplayer** | Next.js + Yjs WebSocket server tích hợp | Cụm Yjs/Liveblocks auto-scale kèm sticky routing & durable document snapshots | CRDT schema, `HumanOverride` contract |
| **Identity & Enterprise Auth** | API key / Auth local đơn giản với 3 role mẫu (`ops`, `lead`, `finops`) | **SSO (SAML/OIDC) + SCIM provisioning**, fine-grained ABAC & hardware MFA cho `T3` | Ma trận quyền theo Risk-Tier (`T0–T3`) |
| **SLO mục tiêu *(ước tính)*** | Replay 200 ca < 3–5 phút; độ trễ UI Inbox < 500 ms | Độ sẵn sàng Control-Plane >= 99.9%; policy eval < 10 ms p95; RPO <= 5 phút | Kiến trúc fail-closed (lỗi proxy thì dừng ghi, không cho agent vượt rào) |

### Lộ trình Di trú Kỹ thuật (Zero-Rewrite Path)
1. **Tuần 1–6:** Đóng băng sớm các hợp đồng **Canonical Graph Schema**, **Action Schema (M1)**, **Domain Event Envelope** và **Shadow Interceptor Header Spec**. Vì lõi `decision_events` đã được chuẩn hóa ngay từ ngày đầu, việc tách module thành dịch vụ riêng khi scale chỉ cần thay adapter trong Application Layer.
2. **Quý 1–2 sau pilot *(ước tính)*:** Bật Postgres RLS + Vault KMS + OTel/Langfuse exporter + S3 Object Lock WORM cho khách hàng đầu tiên yêu cầu SOC 2 readiness.
3. **Quý 3–4 *(ước tính)*:** Đưa Temporal HA cluster, proxy fleet đa vùng và OLAP replica vào vận hành để đáp ứng hàng chục nghìn ca/ngày *(giả định)* trên nhiều tenant song song mà không giảm tốc độ truy hồi tiền lệ hay bảng ROI Ledger.
