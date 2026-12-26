# VeriGraph — Kiến trúc Hệ thống & Thiết kế Kỹ thuật (Living Architecture & Behavioral Verification Workspace)

> **Tài liệu:** Architecture Specification (v1.0)
> **Nguyên tắc thiết kế:** Clean Architecture · Domain-Driven Design (DDD) · Library-First · Zero Self-Grading Verification
> **Quy ước dữ liệu:** Các số liệu thị trường/thực nghiệm năm 2025–2026 được trích dẫn theo **Dữ liệu thực chứng**; mọi ngưỡng SLA, độ trễ, chi phí hạ tầng, token budget và lộ trình thời gian đều được gắn nhãn rõ ràng là *(ước tính)* hoặc *(giả định)*.

---

## 0. Bối cảnh Thực chứng & Động lực Kiến trúc

Trong kỷ nguyên "Post-Vibe-Coding", việc sinh mã gần như miễn phí về mặt thời gian biên: theo **dữ liệu thực chứng** khảo sát Stack Overflow/GitHub (2025–2026), khoảng **84%** lập trình viên đã sử dụng hoặc dự định sử dụng công cụ AI coding và khoảng **50%** dùng hàng ngày. Hệ quả là nút thắt cổ chai của kỹ nghệ phần mềm đã dịch chuyển hoàn toàn từ *tốc độ viết code* sang **Verification Debt** (nợ kiểm chứng) và **Comprehension Debt** (nợ thấu hiểu hệ thống):

- Lượng Pull Request (PR) tăng **+35% đến +57%**, PR do AI hỗ trợ có kích thước lớn gấp **~2.5x**.
- Thời gian code review tăng **+49% đến +56%**; ở một số tổ chức doanh nghiệp (telemetry Faros AI/LinearB), median review time tăng vọt **>440%** (lâu gấp 5x). Ngược lại, số ticket Jira hoàn tất thực tế chỉ tăng khiêm tốn **~13%**.
- Nghiên cứu thực nghiệm trên hàng trăm nghìn commit do AI tạo ra (arXiv/InfoQ) ghi nhận **17%–29%** commit AI phát sinh lỗi hoặc code smell, và **>22%** số lỗi đó không bao giờ được sửa trong production.
- Khoảng trống nhận thức ở mức nguy hiểm: **92%** lãnh đạo tự tin vào AI coding trong khi sự cố production liên quan đến AI tăng **81%**.

Các công cụ hiện tại đều là **point-tool rời rạc** nên không khép kín được vòng lặp:
- **Spec tools** (GitHub Spec Kit, OpenSpec, EasySpecs, AWS Kiro): đứt gãy hoàn toàn với runtime thực tế.
- **PR review bots** (CodeRabbit, Greptile, Augment Cosmos): chủ yếu đọc diff tĩnh, không thực thi kiểm chứng hành vi.
- **Observability** (Datadog, Sentry): phát hiện sau khi sự cố đã xảy ra, không nối ngược về spec hay ràng buộc kiến trúc.
- **Test runners** (Playwright, QA Wolf): dễ mắc bẫy *self-grading* khi AI tự viết test nhại theo code mình vừa sinh, tạo kết quả "xanh giả tạo".

Vì vậy, kiến trúc **VeriGraph** được thiết kế xung quanh một **Core Living System Graph** duy nhất làm Single Source of Truth, nối liền **Intent/Invariant → Code/Contract → Independent Behavioral & Mutation Proof → Shadow Simulation → Runtime Drift/Incident** theo vòng lặp hai chiều.

---

## 1. Tổng quan Kiến trúc Hệ thống (Clean Architecture & DDD)

VeriGraph tuân thủ Clean Architecture với 4 lớp tách biệt nghiêm ngặt:
1. **Domain Core (Living System Graph & Event Ledger):** Định nghĩa thực thể đồ thị, cạnh quan hệ, luật bất biến (invariants) và sự kiện miền bất biến (append-only `domain_events`). Không phụ thuộc framework hay LLM SDK.
2. **Application & Orchestration Layer:** Điều phối 5 Bounded Context (5 module composable), quản lý state machine của verification run, human-in-the-loop gate, token budget và event dispatch (Outbox Pattern).
3. **Interface Adapters:** REST/GraphQL/WebSocket API cho UI Studio, **Bi-directional MCP Server** cho coding agents (Cursor, Claude Code), GitHub App/Webhooks/Actions Adapter, và Telemetry Ingestors (OpenTelemetry, Sentry).
4. **Infrastructure & Execution Plane:** PostgreSQL + `pgvector` + JSONB, Redis/Queue (khi scale), AST parser workers (`tree-sitter`), Verification & Mutation runners, và ephemeral microVM/container Sandboxes.

### 1.1 Sơ đồ Kiến trúc Tổng thể

```mermaid
flowchart LR
    subgraph EXT_DEV["Lớp Tích hợp Phát triển & Tác tử AI"]
        IDE["Cursor / Claude Code (MCP Client)"]
        GH["GitHub / GitHub Actions (PR & Webhooks)"]
        UI["VeriGraph Web Studio (Canvas & Diff Map)"]
    end

    subgraph EDGE["Cổng Giao tiếp & Adapter Layer"]
        MCP["Bi-directional MCP Server (Tools / Resources / Prompts)"]
        GW["API Gateway & Webhook Verifier (RBAC / Auth)"]
        ING["Telemetry Ingestor (OTel / Sentry / Alerts)"]
    end

    subgraph MODS["5 Module Composable (Bounded Contexts)"]
        M1["Module 1: Intent & Invariant Canvas"]
        M2["Module 2: Living Architecture & Blast-Radius Map"]
        M3["Module 3: Independent Behavioral & Mutation Engine"]
        M4["Module 4: Pre-Merge Shadow Sandbox & Simulator"]
        M5["Module 5: Runtime Drift & Incident Loop"]
    end

    subgraph CORE["Lõi Đồ thị Sống (Single Source of Truth)"]
        GRAPH[("Core Living System Graph (PostgreSQL + pgvector + JSONB)")]
        EVENTS[("Immutable Domain Event Ledger (Append-Only + Outbox)")]
    end

    subgraph EXEC["Execution & AI Guardrail Plane"]
        AST["AST & Dependency Workers (tree-sitter / ts-morph / libcst)"]
        SBX["Ephemeral Sandbox Pool (Docker -> Firecracker / E2B)"]
        LLM["Model Router & Cost Guardrails (Cache / Tiering / ZDR)"]
    end

    subgraph EXT_OBS["Lớp Runtime Production"]
        PROD["Production Services (OTel Traces / Metrics / Logs)"]
        SENTRY["Sentry / PagerDuty (Incident Webhooks)"]
    end

    IDE <-->|"JSON-RPC / Streamable HTTP"| MCP
    GH <-->|"Webhooks / Checks API"| GW
    UI <-->|"REST / WebSocket"| GW
    PROD -->|"OTLP gRPC / HTTP"| ING
    SENTRY -->|"Signed Webhook"| ING

    MCP <--> M1
    MCP <--> M2
    MCP <--> M3
    GW <--> M1
    GW <--> M2
    GW <--> M3
    GW <--> M4
    ING --> M5

    M1 <-->|"Read/Write Nodes & Specs"| GRAPH
    M2 <-->|"Sync AST & Impact Edges"| GRAPH
    M3 <-->|"Link Proofs & Mutants"| GRAPH
    M4 <-->|"Record Sim Contracts"| GRAPH
    M5 <-->|"Correlate Drift & Incidents"| GRAPH

    M1 --> EVENTS
    M2 --> EVENTS
    M3 --> EVENTS
    M4 --> EVENTS
    M5 --> EVENTS
    EVENTS -.->|"Async Triggers"| M2
    EVENTS -.->|"Async Triggers"| M3
    EVENTS -.->|"Async Triggers"| M4
    EVENTS -.->|"Regression Loop"| M1

    M2 --> AST
    M3 --> SBX
    M4 --> SBX
    M1 --> LLM
    M2 --> LLM
    M3 --> LLM
    M5 --> LLM
```

### 1.2 Nguyên tắc Bất biến của Kiến trúc (Architectural Invariants)

1. **Zero Self-Grading Guarantee:** Mã kiểm chứng hành vi trong Module 3 **không được phép** sao chép nguyên xi assertion do cùng một LLM/PR tạo ra để tự chấm điểm. Engine tách biệt *Invariant Generator* (đọc từ `IntentSpec` + `ApiContract` + lịch sử `IncidentRecord`) khỏi *Mutant Evaluator* (biến đổi AST của mã nguồn PR để chứng minh test thực sự bắt được lỗi logic).
2. **Append-Only Provenance:** Mọi node/edge thay đổi đều phát sinh một bản ghi bất biến trong `domain_events` kèm `source_type` (`human`, `ast_parser`, `verifier`, `runtime_otel`, `agent_proposed`) và `evidence_hash`.
3. **Human-Gated Invariant Weakening:** Coding agent qua MCP được phép *đọc* toàn bộ đồ thị và *đề xuất* invariant mới (`status = 'proposed'`), nhưng **bị cấm tuyệt đối** tự ý xóa hoặc hạ cấp invariant đang `approved`.
4. **Deterministic-First Verification:** Mọi kiểm tra xác định (AST diff, dependency traversal, contract schema validation, property-based testing, mutation testing) luôn chạy **trước** khi gọi LLM để tiết kiệm chi phí và giữ tính tái lập.

---

## 2. Thiết kế Lõi Đồ thị Sống (Canonical Living System Graph Schema)

Thay vì triển khai sớm một cụm Neo4j tách biệt làm tăng chi phí vận hành và đứt gãy ACID transaction, VeriGraph sử dụng **PostgreSQL 16+ kết hợp `pgvector` + `JSONB` + Recursive CTEs + bảng sự kiện bất biến** theo nguyên tắc Library-First. Kiến trúc này hỗ trợ tìm kiếm ngữ nghĩa (HNSW vector search), duyệt đồ thị đa bước (blast-radius traversal) và toàn vẹn quan hệ (foreign key + Row-Level Security multi-tenancy) trong cùng một giao dịch.

### 2.1 Danh mục Node Types (Thực thể Đồ thị Cốt lõi)

Tất cả các node chia sẻ lớp định danh chuẩn `(id, tenant_id, repo_id, node_type, canonical_key, version, valid_from, valid_to, content_hash, provenance, status)`.

| Node Type | Bounded Context sở hữu | Khóa định danh (`canonical_key`) | Thuộc tính cốt lõi (`properties` JSONB) | Trường Provenance & Versioning |
| :--- | :--- | :--- | :--- | :--- |
| `IntentSpec` | Module 1 | `spec:{slug}` | `title`, `problem_statement`, `acceptance_criteria[]`, `owners[]`, `doc_uri`, `priority` | `source_type` (`human`/`agent_proposed`), `approved_by`, `approved_at`, `spec_rev` |
| `DomainInvariant` | Module 1 / 5 | `inv:{domain}:{code}` | `statement`, `formal_expr` (JSON/DSL/Z3 ref), `severity` (`critical`/`high`/`medium`), `scope_paths[]`, `enforcement_mode` (`block`/`warn`), `regression_origin_id` | `origin_kind` (`spec`/`extracted`/`incident`), `confidence` (`0..1`), `status` (`proposed`/`approved`/`deprecated`), `version` |
| `CodeEntity` | Module 2 | `code:{lang}:{path}:{symbol}` | `kind` (`module`/`class`/`function`/`route`/`job`), `file_path`, `symbol_name`, `signature`, `start_line`, `end_line`, `ast_hash`, `complexity_score`, `is_exported` | `commit_sha`, `parser_version` (`tree-sitter`), `last_seen_at` |
| `ApiContract` | Module 2 / 4 | `api:{protocol}:{method}:{route}` | `protocol` (`http`/`grpc`/`graphql`/`mcp`/`event`), `request_schema`, `response_schema`, `error_codes[]`, `auth_scopes[]`, `breaking_hash` | `extracted_from` (`openapi`/`zod`/`pydantic`/`ast`), `schema_version` |
| `DataSchema` | Module 2 / 4 | `db:{engine}:{table_or_topic}` | `columns[]`, `indexes[]`, `constraints[]`, `pii_tags[]`, `migration_file` | `commit_sha`, `migration_rev` |
| `DependencyNode` | Module 2 | `dep:{ecosystem}:{pkg}` | `package_name`, `semver_constraint`, `resolved_version`, `license`, `is_internal` | `lockfile_path`, `lockfile_hash` |
| `PullRequest` | Module 2 / 3 / 4 | `pr:{host}:{org}/{repo}#{num}` | `number`, `title`, `author_kind` (`human`/`ai_assisted`/`bot`), `base_sha`, `head_sha`, `changed_files[]`, `diff_stats`, `blast_radius_score` | `github_pr_id`, `synced_at`, `verdict` (`pass`/`fail`/`warn`/`pending`) |
| `VerificationArtifact` | Module 3 | `ver:{pr_num}:{inv_code}:{run_seq}` | `runner` (`fast-check`/`hypothesis`/`z3`/`schemathesis`/`playwright`), `verdict`, `counterexample`, `duration_ms`, `logs_uri`, `test_fingerprint`, `is_independent` | `artifact_hash`, `sandbox_image_digest`, `executed_at` |
| `MutationRun` | Module 3 | `mut:{pr_num}:{target_key}:{run_seq}` | `mutator` (`stryker`/`mutmut`), `total_mutants`, `killed`, `survived`, `timeout`, `mutation_score`, `surviving_samples[]` | `commit_sha`, `tool_version`, `executed_at` |
| `ShadowSimulation` | Module 4 | `sim:{pr_num}:{scenario_id}` | `scenario_type` (`traffic_replay`/`contract_fuzz`/`migration_dryrun`), `p95_latency_ms`, `error_rate_delta`, `contract_diffs[]`, `schema_safe` | `replay_window_hash`, `env_digest`, `executed_at` |
| `RuntimeSignal` | Module 5 | `sig:{service}:{metric_or_span}:{bucket}` | `signal_kind` (`otel_trace`/`latency_drift`/`error_rate`/`contract_mismatch`), `baseline_val`, `observed_val`, `z_score`, `sample_trace_ids[]` | `otel_resource_hash`, `window_start`, `window_end` |
| `IncidentRecord` | Module 5 | `inc:{provider}:{external_id}` | `severity`, `title`, `stack_signature`, `root_cause_hypothesis`, `linked_deploy_sha`, `linked_pr_num`, `status` (`open`/`triaged`/`encoded_as_invariant`/`resolved`) | `provider` (`sentry`/`pagerduty`/`datadog`), `occurred_at`, `raw_event_hash` |

### 2.2 Danh mục Edge Types (Quan hệ Có hướng & Ngữ nghĩa)

| Edge Type | Nguồn (`src`) → Đích (`dst`) | Cardinality | Ngữ nghĩa & Ứng dụng |
| :--- | :--- | :--- | :--- |
| `SPECIFIES` | `IntentSpec` → `ApiContract` \| `CodeEntity` \| `DataSchema` | M:N | Spec mô tả hành vi mong đợi của hợp đồng hoặc module code nào. |
| `CONSTRAINS` | `DomainInvariant` → `CodeEntity` \| `ApiContract` \| `DataSchema` | M:N | Ràng buộc bất biến bắt buộc áp dụng lên thực thể nào (khóa chính cho Blast-Radius). |
| `IMPLEMENTS` | `CodeEntity` → `ApiContract` \| `IntentSpec` | M:N | Hàm/controller/handler hiện thực hóa endpoint hay spec nào. |
| `CALLS` | `CodeEntity` → `CodeEntity` | M:N | Đồ thị gọi hàm tĩnh & động (call graph) dùng để truy vết tác động bắc cầu. |
| `READS_WRITES` | `CodeEntity` → `DataSchema` | M:N | Truy cập đọc/ghi bảng DB hoặc message topic (kèm `properties.access: read\|write\|ddl`). |
| `EXPOSES` | `CodeEntity` → `ApiContract` | 1:N | Entrypoint public phơi bày API/event/MCP contract ra bên ngoài. |
| `DEPENDS_ON` | `CodeEntity` → `DependencyNode` | M:N | Phụ thuộc vào package/thư viện ngoài hoặc internal workspace. |
| `CHANGES` | `PullRequest` → `CodeEntity` \| `ApiContract` \| `DataSchema` | 1:N | Tập thực thể thay đổi trực tiếp trong diff của PR (`diff_kind`: `add`/`mod`/`del`). |
| `IMPACTS` | `PullRequest` → `DomainInvariant` \| `ApiContract` \| `CodeEntity` | 1:N | Tập thực thể bị ảnh hưởng gián tiếp qua truy vết đồ thị (kèm `hop_distance`, `risk_score`). |
| `PROVES` | `VerificationArtifact` → `DomainInvariant` \| `PullRequest` | M:N | Bằng chứng kiểm chứng hành vi xác nhận hoặc bác bỏ một invariant trên PR. |
| `KILLS_MUTANT` | `VerificationArtifact` → `MutationRun` | 1:N | Liên kết bộ kiểm thử độc lập với kết quả mutation testing (chống xanh giả tạo). |
| `SIMULATES` | `ShadowSimulation` → `PullRequest` \| `ApiContract` | M:N | Kết quả mô phỏng shadow sandbox cho một PR hoặc hợp đồng API cụ thể. |
| `OBSERVED_BY` | `CodeEntity` \| `ApiContract` → `RuntimeSignal` | 1:N | Ánh xạ OTel span/route production về đúng node code & contract trong đồ thị. |
| `VIOLATES` | `RuntimeSignal` \| `IncidentRecord` \| `VerificationArtifact` → `DomainInvariant` | M:N | Ghi nhận vi phạm bất biến ở pre-merge hoặc production runtime. |
| `REMEDIATES` | `PullRequest` \| `DomainInvariant` → `IncidentRecord` | M:N | PR vá lỗi hoặc Regression Invariant mới sinh ra để chặn sự cố tái diễn. |
| `SUPERSEDES` | `Node(vN+1)` → `Node(vN)` | 1:1 | Lịch sử tiến hóa phiên bản (version lineage) của spec, invariant hoặc contract. |

### 2.3 Sơ đồ Thực thể Tầng Lưu trữ (`erDiagram`)

```mermaid
erDiagram
    TENANTS ||--o{ REPOSITORIES : owns
    REPOSITORIES ||--o{ GRAPH_NODES : contains
    REPOSITORIES ||--o{ GRAPH_EDGES : contains
    REPOSITORIES ||--o{ DOMAIN_EVENTS : records
    REPOSITORIES ||--o{ OUTBOX_MESSAGES : dispatches
    GRAPH_NODES ||--o{ GRAPH_EDGES : src_node
    GRAPH_NODES ||--o{ GRAPH_EDGES : dst_node
    GRAPH_NODES ||--o{ NODE_VERSIONS : tracks_history

    TENANTS {
        uuid id PK
        text slug UK
        text plan_tier
        integer monthly_token_budget
    }
    REPOSITORIES {
        uuid id PK
        uuid tenant_id FK
        text full_name
        text default_branch
        text active_commit_sha
    }
    GRAPH_NODES {
        uuid id PK
        uuid tenant_id FK
        uuid repo_id FK
        text node_type
        text canonical_key
        integer version
        text status
        jsonb properties
        vector embedding
        jsonb provenance
        text content_hash
        timestamptz valid_from
        timestamptz valid_to
    }
    GRAPH_EDGES {
        uuid id PK
        uuid tenant_id FK
        uuid repo_id FK
        uuid src_node_id FK
        uuid dst_node_id FK
        text edge_type
        real weight
        jsonb properties
        text commit_sha
        timestamptz valid_from
        timestamptz valid_to
    }
    DOMAIN_EVENTS {
        bigserial seq PK
        uuid event_id UK
        uuid tenant_id FK
        uuid repo_id FK
        text aggregate_type
        uuid aggregate_id
        text event_type
        integer event_version
        jsonb payload
        text actor_kind
        text actor_id
        text correlation_id
        text evidence_hash
        timestamptz occurred_at
    }
```

### 2.4 PostgreSQL DDL Cụ thể (Production-Grade Schema)

```sql
-- Yêu cầu extensions chuẩn (PostgreSQL 16+)
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS vector;

-- 1. Quản lý tenant & repository (cô lập multi-tenancy)
CREATE TABLE tenants (
    id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    slug                    text NOT NULL UNIQUE,
    name                    text NOT NULL,
    plan_tier               text NOT NULL CHECK (plan_tier IN ('free', 'pro', 'team', 'enterprise')),
    monthly_token_budget    integer NOT NULL DEFAULT 5000000,
    monthly_sandbox_minutes integer NOT NULL DEFAULT 500,
    data_residency          text NOT NULL DEFAULT 'global',
    created_at              timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE repositories (
    id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id           uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    provider            text NOT NULL CHECK (provider IN ('github', 'gitlab')),
    external_id         text NOT NULL,
    full_name           text NOT NULL,
    default_branch      text NOT NULL DEFAULT 'main',
    primary_languages   text[] NOT NULL DEFAULT ARRAY[]::text[],
    active_commit_sha   text,
    last_indexed_at     timestamptz,
    created_at          timestamptz NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, provider, external_id)
);

-- 2. Bảng Graph Nodes (hỗ trợ JSONB linh hoạt + pgvector semantic search + bi-temporal versioning)
CREATE TABLE graph_nodes (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    repo_id         uuid NOT NULL REFERENCES repositories(id) ON DELETE CASCADE,
    node_type       text NOT NULL CHECK (node_type IN (
        'IntentSpec', 'DomainInvariant', 'CodeEntity', 'ApiContract',
        'DataSchema', 'DependencyNode', 'PullRequest', 'VerificationArtifact',
        'MutationRun', 'ShadowSimulation', 'RuntimeSignal', 'IncidentRecord'
    )),
    canonical_key   text NOT NULL,
    version         integer NOT NULL DEFAULT 1,
    status          text NOT NULL DEFAULT 'active'
                    CHECK (status IN ('proposed', 'approved', 'active', 'deprecated', 'superseded')),
    properties      jsonb NOT NULL DEFAULT '{}'::jsonb,
    embedding       vector(1536),
    provenance      jsonb NOT NULL, -- {source_type, actor_id, commit_sha, confidence, evidence_uri}
    content_hash    text NOT NULL,
    valid_from      timestamptz NOT NULL DEFAULT now(),
    valid_to        timestamptz, -- NULL nghĩa là phiên bản đang có hiệu lực
    created_at      timestamptz NOT NULL DEFAULT now(),
    UNIQUE (repo_id, node_type, canonical_key, version)
);

-- Chỉ cho phép tối đa 1 bản ghi hiện hành (valid_to IS NULL) cho mỗi (repo_id, node_type, canonical_key)
CREATE UNIQUE INDEX idx_graph_nodes_active_key
    ON graph_nodes (repo_id, node_type, canonical_key)
    WHERE valid_to IS NULL;

CREATE INDEX idx_graph_nodes_lookup
    ON graph_nodes (tenant_id, repo_id, node_type, status)
    WHERE valid_to IS NULL;

CREATE INDEX idx_graph_nodes_props_gin
    ON graph_nodes USING gin (properties jsonb_path_ops);

CREATE INDEX idx_graph_nodes_embedding_hnsw
    ON graph_nodes USING hnsw (embedding vector_cosine_ops)
    WITH (m = 16, ef_construction = 64);

-- 3. Bảng Graph Edges (quan hệ có hướng + metadata trọng số rủi ro)
CREATE TABLE graph_edges (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    repo_id         uuid NOT NULL REFERENCES repositories(id) ON DELETE CASCADE,
    src_node_id     uuid NOT NULL REFERENCES graph_nodes(id) ON DELETE CASCADE,
    dst_node_id     uuid NOT NULL REFERENCES graph_nodes(id) ON DELETE CASCADE,
    edge_type       text NOT NULL CHECK (edge_type IN (
        'SPECIFIES', 'CONSTRAINS', 'IMPLEMENTS', 'CALLS', 'READS_WRITES',
        'EXPOSES', 'DEPENDS_ON', 'CHANGES', 'IMPACTS', 'PROVES',
        'KILLS_MUTANT', 'SIMULATES', 'OBSERVED_BY', 'VIOLATES',
        'REMEDIATES', 'SUPERSEDES'
    )),
    weight          real NOT NULL DEFAULT 1.0 CHECK (weight >= 0.0 AND weight <= 1.0),
    properties      jsonb NOT NULL DEFAULT '{}'::jsonb,
    commit_sha      text,
    provenance      jsonb NOT NULL,
    valid_from      timestamptz NOT NULL DEFAULT now(),
    valid_to        timestamptz,
    created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX idx_graph_edges_active_unique
    ON graph_edges (repo_id, src_node_id, edge_type, dst_node_id)
    WHERE valid_to IS NULL;

CREATE INDEX idx_graph_edges_traverse_fwd
    ON graph_edges (repo_id, src_node_id, edge_type)
    WHERE valid_to IS NULL;

CREATE INDEX idx_graph_edges_traverse_rev
    ON graph_edges (repo_id, dst_node_id, edge_type)
    WHERE valid_to IS NULL;

-- 4. Bảng Domain Events bất biến (Append-Only Event Ledger)
CREATE TABLE domain_events (
    seq             bigserial PRIMARY KEY,
    event_id        uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
    tenant_id       uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
    repo_id         uuid REFERENCES repositories(id) ON DELETE RESTRICT,
    aggregate_type  text NOT NULL,
    aggregate_id    uuid NOT NULL,
    event_type      text NOT NULL,
    event_version   integer NOT NULL DEFAULT 1,
    payload         jsonb NOT NULL,
    actor_kind      text NOT NULL CHECK (actor_kind IN ('human', 'system', 'coding_agent', 'verifier', 'telemetry')),
    actor_id        text NOT NULL,
    correlation_id  text NOT NULL,
    causation_id    uuid,
    evidence_hash   text NOT NULL,
    occurred_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_domain_events_repo_seq
    ON domain_events (tenant_id, repo_id, seq DESC);
CREATE INDEX idx_domain_events_type_time
    ON domain_events (event_type, occurred_at DESC);
CREATE INDEX idx_domain_events_corr
    ON domain_events (correlation_id);

-- Khóa cứng tính bất biến: cấm UPDATE / DELETE trên domain_events
CREATE OR REPLACE FUNCTION forbid_domain_event_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'domain_events is append-only; % is forbidden', TG_OP;
END;
$$;

CREATE TRIGGER trg_domain_events_immutable
    BEFORE UPDATE OR DELETE ON domain_events
    FOR EACH ROW EXECUTE FUNCTION forbid_domain_event_mutation();

-- 5. Transactional Outbox đảm bảo giao hàng sự kiện tối thiểu 1 lần (at-least-once)
CREATE TABLE outbox_messages (
    id              bigserial PRIMARY KEY,
    event_id        uuid NOT NULL REFERENCES domain_events(event_id),
    topic           text NOT NULL,
    status          text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'published', 'failed')),
    attempts        integer NOT NULL DEFAULT 0,
    next_retry_at   timestamptz NOT NULL DEFAULT now(),
    last_error      text,
    created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_outbox_pending
    ON outbox_messages (status, next_retry_at)
    WHERE status = 'pending';

-- 6. Bật Row-Level Security (RLS) bắt buộc cô lập tenant
ALTER TABLE repositories ENABLE ROW LEVEL SECURITY;
ALTER TABLE graph_nodes ENABLE ROW LEVEL SECURITY;
ALTER TABLE graph_edges ENABLE ROW LEVEL SECURITY;
ALTER TABLE domain_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation_nodes ON graph_nodes
    USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid);
CREATE POLICY tenant_isolation_edges ON graph_edges
    USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid);
CREATE POLICY tenant_isolation_repos ON repositories
    USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid);
CREATE POLICY tenant_isolation_events ON domain_events
    USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid);
```

### 2.5 TypeScript Interfaces Tương ứng (Domain Layer)

```typescript
export type GraphNodeType =
  | 'IntentSpec'
  | 'DomainInvariant'
  | 'CodeEntity'
  | 'ApiContract'
  | 'DataSchema'
  | 'DependencyNode'
  | 'PullRequest'
  | 'VerificationArtifact'
  | 'MutationRun'
  | 'ShadowSimulation'
  | 'RuntimeSignal'
  | 'IncidentRecord';

export type GraphEdgeType =
  | 'SPECIFIES'
  | 'CONSTRAINS'
  | 'IMPLEMENTS'
  | 'CALLS'
  | 'READS_WRITES'
  | 'EXPOSES'
  | 'DEPENDS_ON'
  | 'CHANGES'
  | 'IMPACTS'
  | 'PROVES'
  | 'KILLS_MUTANT'
  | 'SIMULATES'
  | 'OBSERVED_BY'
  | 'VIOLATES'
  | 'REMEDIATES'
  | 'SUPERSEDES';

export type NodeStatus = 'proposed' | 'approved' | 'active' | 'deprecated' | 'superseded';

export type ActorKind = 'human' | 'system' | 'coding_agent' | 'verifier' | 'telemetry';

export interface Provenance {
  sourceType: 'human' | 'ast_parser' | 'llm_extracted' | 'agent_proposed' | 'verifier' | 'runtime_otel' | 'incident';
  actorId: string;
  commitSha?: string;
  confidence: number; // 0..1
  evidenceUri?: string;
  toolVersion?: string;
}

export interface GraphNode<TProps extends Record<string, unknown> = Record<string, unknown>> {
  id: string;
  tenantId: string;
  repoId: string;
  nodeType: GraphNodeType;
  canonicalKey: string;
  version: number;
  status: NodeStatus;
  properties: TProps;
  provenance: Provenance;
  contentHash: string;
  validFrom: string; // ISO-8601
  validTo: string | null;
}

export interface DomainInvariantProps extends Record<string, unknown> {
  statement: string;
  formalExpr?: string;
  severity: 'critical' | 'high' | 'medium';
  scopePaths: string[];
  enforcementMode: 'block' | 'warn';
  originKind: 'spec' | 'extracted' | 'incident';
  regressionOriginId?: string;
}

export interface VerificationVerdict {
  prId: string;
  overallVerdict: 'pass' | 'fail' | 'warn' | 'insufficient_proof';
  mutationScore: number; // 0..1
  invariantsChecked: number;
  invariantsPassed: number;
  invariantsFailed: Array<{
    invariantKey: string;
    severity: 'critical' | 'high' | 'medium';
    counterexample?: unknown;
    survivingMutantSamples: string[];
  }>;
  evidenceHash: string;
}

export interface GraphEdge<TProps extends Record<string, unknown> = Record<string, unknown>> {
  id: string;
  tenantId: string;
  repoId: string;
  srcNodeId: string;
  dstNodeId: string;
  edgeType: GraphEdgeType;
  weight: number; // 0..1
  properties: TProps;
  commitSha?: string;
  provenance: Provenance;
  validFrom: string;
  validTo: string | null;
}

export interface DomainEvent<TPayload extends Record<string, unknown> = Record<string, unknown>> {
  seq: number;
  eventId: string;
  tenantId: string;
  repoId?: string;
  aggregateType: string;
  aggregateId: string;
  eventType:
    | 'invariant.proposed'
    | 'invariant.approved'
    | 'invariant.deprecated'
    | 'graph.synced'
    | 'pr.blast_radius.computed'
    | 'verification.completed'
    | 'mutation.scored'
    | 'sandbox.simulation.completed'
    | 'runtime.drift.detected'
    | 'incident.ingested'
    | 'regression.invariant.drafted';
  eventVersion: number;
  payload: TPayload;
  actorKind: ActorKind;
  actorId: string;
  correlationId: string;
  causationId?: string;
  evidenceHash: string;
  occurredAt: string;
}
```

---

## 3. Đặc tả 5 Module Composable & Cơ chế Kết hợp Chéo (Cross-Module Flywheel)

Điểm khác biệt cốt lõi của VeriGraph so với các point-tool rời rạc là **5 module độc lập nhưng cộng hưởng chéo thông qua Core Living System Graph**: đầu ra của module sau làm giàu ngữ cảnh và độ chính xác của module trước, tạo hiệu ứng flywheel tích lũy tri thức theo thời gian cho từng codebase.

### 3.1 Ma trận Input / Output / Domain Events & Flywheel

| Module (Bounded Context) | Input chính | Output chính | Domain Events phát ra (Emits) | Domain Events lắng nghe (Subscribes) | Cơ chế kết hợp chéo (Flywheel) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **M1: Intent & Invariant Canvas** (Multiplayer Spec Studio) | Spec markdown/ADR/PRD, ghi chú PM/Tech Lead, đề xuất invariant từ AI hoặc sự cố production. | `IntentSpec` & `DomainInvariant` có cấu trúc (ngôn ngữ tự nhiên + DSL/assertion spec) gắn trực tiếp vào node code/contract. | `invariant.proposed`, `invariant.approved`, `invariant.deprecated` | `incident.ingested`, `regression.invariant.drafted`, `graph.synced` | Biến tri thức ngầm trong đầu kỹ sư & bài học sự cố (M5) thành hợp đồng máy đọc được cho M2 đánh dấu tác động, M3 kiểm chứng độc lập, và Cursor/Claude Code đọc qua MCP trước khi sửa code. |
| **M2: Living Architecture & Semantic Blast-Radius Map** | Repo git commits, PR diff, AST (`tree-sitter`), lockfiles, OpenAPI/Zod/Pydantic schemas. | Đồ thị `CodeEntity`/`ApiContract`/`DataSchema`, cạnh `CALLS`/`READS_WRITES`, bản đồ **Blast Radius** theo từng PR (hop distance, risk score, invariants chạm tới). | `graph.synced`, `pr.blast_radius.computed` | `invariant.approved`, `incident.ingested` | Không chỉ vẽ sơ đồ cho người đọc (giảm Comprehension Debt): M2 thu hẹp phạm vi mục tiêu cực chính xác cho M3 chạy mutation testing (chỉ mutate node bị ảnh hưởng thay vì toàn repo) và cho M4 chọn kịch bản replay phù hợp. |
| **M3: Independent Behavioral & Mutation Proof Engine** | `pr.blast_radius.computed`, `DomainInvariant` liên quan, PR head/base AST. | Property-based tests (`fast-check`/`Hypothesis`), SMT checks (`Z3`), contract tests (`Schemathesis`), báo cáo **Mutation Score** (`Stryker`/`mutmut`) & `VerificationArtifact` kèm counterexample. | `verification.completed`, `mutation.scored` | `pr.blast_radius.computed`, `invariant.approved`, `regression.invariant.drafted` | Triệt tiêu "xanh giả tạo" của test do AI tự viết: nếu mutation score dưới ngưỡng hoặc counterexample vi phạm invariant, M3 chặn verdict PR và gửi counterexample ngược lại cho MCP để coding agent sửa đúng gốc rễ. |
| **M4: Pre-Merge Shadow Sandbox & Contract Simulator** | PR container image / build artifact, `ApiContract` diffs, migration SQL, kịch bản traffic mẫu đã ẩn danh PII. | Kết quả dry-run migration DB, contract fuzzing đa dịch vụ, chênh lệch latency/error rate (`ShadowSimulation`), cảnh báo breaking change trước khi merge. | `sandbox.simulation.completed` | `pr.blast_radius.computed`, `verification.completed` | M3 chứng minh logic nội hàm từng hàm; M4 chứng minh hành vi tích hợp liên dịch vụ & tương thích ngược khi đụng schema/API thật, giảm rủi ro sự cố production ngay trước nút Merge. |
| **M5: Runtime Drift & Incident-to-Invariant Loop** | OpenTelemetry traces/metrics, webhook Sentry/PagerDuty/Datadog, deploy SHA metadata. | `RuntimeSignal` phát hiện sai lệch giữa hành vi production và giả định lúc design; tự động trích xuất bản nháp **Regression Invariant** gắn vào `IncidentRecord`. | `runtime.drift.detected`, `incident.ingested`, `regression.invariant.drafted` | `sandbox.simulation.completed`, `graph.synced` | Đóng kín vòng lặp mà observability truyền thống bỏ ngỏ: mọi sự cố hoặc drift đều tự chuyển hóa thành đề xuất `DomainInvariant` trong M1 và test hồi quy độc lập trong M3 — biến mỗi lần đau ở production thành miễn dịch vĩnh viễn. |

### 3.2 Đặc tả Bi-directional MCP Server Contract

VeriGraph cung cấp MCP Server chuẩn (`@modelcontextprotocol/sdk`) hỗ trợ **Streamable HTTP** (cho cloud/team) và **stdio** (cho local dev / Hackathon demo), kết nối hai chiều với **Cursor**, **Claude Code**, và **GitHub Actions**.

#### A. MCP Tools

| Tên Tool | Hướng | Input Schema (tóm tắt) | Output Schema (tóm tắt) | Ràng buộc An toàn |
| :--- | :--- | :--- | :--- | :--- |
| `verigraph_query_architecture` | Read | `{ repoId: string, query: string, nodeTypes?: GraphNodeType[], depth?: 1\|2\|3 }` | `{ nodes: GraphNode[], edges: GraphEdge[], summary: string, staleCommit: boolean }` | Chỉ trả node thuộc `tenant_id` được cấp phép; ẩn secrets đã redact. |
| `verigraph_get_invariants` | Read | `{ repoId: string, filePaths?: string[], symbols?: string[], includeProposed?: boolean }` | `{ invariants: Array<{ key, statement, severity, enforcementMode, formalExpr?, linkedIncidents[] }> }` | Trả cả invariant nguồn gốc `incident` để agent không lặp lại lỗi cũ. |
| `verigraph_analyze_blast_radius` | Read | `{ repoId: string, baseRef: string, headDiff: string, maxHops?: number }` | `{ riskLevel: 'low'\|'medium'\|'high'\|'critical', impactedContracts[], impactedInvariants[], impactedSchemas[], recommendedChecks[] }` | Deterministic AST traversal trước; LLM chỉ tóm tắt khi `riskLevel >= 'medium'`. |
| `verigraph_verify_behavior` | Execute | `{ repoId: string, prNumber?: number, targetSymbols: string[], runMutation?: boolean, tokenBudget?: number }` | `{ verdict: 'pass'\|'fail'\|'warn'\|'insufficient_proof', mutationScore: number, counterexamples[], survivingMutants[], evidenceHash: string }` | Chạy trong ephemeral sandbox; không chấp nhận test script do caller tự ghi đè assertion gốc. |
| `verigraph_run_shadow_sim` | Execute | `{ repoId: string, prNumber: number, scenarios?: string[] }` | `{ simId: string, breakingContractDiffs[], migrationSafe: boolean, errorRateDelta: number, p95LatencyDeltaMs: number }` | Chặn outbound egress ngoài loopback/mock gateway nội bộ. |
| `verigraph_propose_invariant` | Write (Gated) | `{ repoId: string, statement: string, scopePaths: string[], severity: 'critical'\|'high'\|'medium', rationale: string, sourceRef?: string }` | `{ invariantKey: string, status: 'proposed', reviewUrl: string, eventId: string }` | **Bắt buộc `status='proposed'`**; agent KHÔNG thể set `approved` hay ghi đè invariant cũ. |
| `verigraph_ingest_incident_trace` | Write (Gated) | `{ repoId: string, provider: string, externalId: string, stackTrace: string, traceId?: string }` | `{ incidentKey: string, suspectedCommitSha?, violatedInvariants[], draftInvariantKey? }` | Redact PII/secrets trước khi ghi vào `domain_events` và sinh embedding. |
| `verigraph_explain_proof_failure` | Read | `{ repoId: string, evidenceHash: string, includeFixHints?: boolean }` | `{ rootCause: string, violatedInvariantKey: string, minimalReproInput: unknown, affectedFiles[], safeFixConstraints[] }` | Hướng dẫn coding agent sửa lỗi nhưng **không** cung cấp cách tắt/nới invariant. |

#### B. MCP Resources & Prompts

- **Resources (read-only URIs):**
  - `verigraph://repo/{repoId}/graph/summary` — bản đồ tóm tắt module, entrypoints, DB tables và hotspots độ phức tạp cao.
  - `verigraph://repo/{repoId}/invariants/active` — toàn bộ `DomainInvariant` đang ở trạng thái `approved`.
  - `verigraph://pr/{prId}/blast-radius` — payload JSON đầy đủ của blast radius và đường dẫn phụ thuộc bắc cầu.
  - `verigraph://pr/{prId}/proof-report` — bằng chứng xác minh độc lập, mutation score, surviving mutants.
  - `verigraph://incident/{incidentId}/regression-draft` — bản nháp invariant và counterexample trích từ sự cố production.
- **Prompts (tái sử dụng trong Cursor / Claude Code):**
  - `pre_edit_safety_check` — buộc coding agent nạp invariant & blast radius trước khi sửa file thuộc đường dẫn nhạy cảm.
  - `post_incident_invariant_authoring` — hướng dẫn kỹ sư chuyển nhanh stack trace/OTel drift thành `DomainInvariant` chuẩn DSL.

### 3.3 Kịch bản End-to-End xuyên suốt cả 5 Module (`sequenceDiagram`)

Kịch bản: Một coding agent (Cursor) sửa logic hoàn tiền (refund) trong dịch vụ thanh toán, PR qua được unit test do chính AI viết, nhưng bị VeriGraph phát hiện & khép kín từ pre-edit đến runtime incident.

```mermaid
sequenceDiagram
    autonumber
    actor Dev as Dev / Cursor Agent
    participant MCP as Bi-directional MCP Server
    participant M1 as M1: Intent & Invariant
    participant M2 as M2: Living Architecture
    participant M3 as M3: Independent Proof
    participant M4 as M4: Shadow Sandbox
    participant M5 as M5: Runtime Drift Loop
    participant G as Core Graph & Event Ledger
    participant PROD as Production (OTel / Sentry)

    Dev->>MCP: 1. verigraph_get_invariants("billing/refund.ts")
    MCP->>G: Truy vấn CONSTRAINS & IMPLEMENTS
    G-->>MCP: Trả INV-BILL-04 ("Không hoàn vượt tổng đã thu")
    MCP-->>Dev: Trả ràng buộc & cảnh báo blast radius trước khi sửa

    Dev->>M2: 2. Mở PR #412 (kèm unit test do AI tự viết đang XANH)
    M2->>M2: AST diff (tree-sitter) + Recursive CTE traversal
    M2->>G: Ghi CHANGES / IMPACTS + emit pr.blast_radius.computed
    M2-->>M3: Trigger kiểm chứng mục tiêu (refundService + invoiceApi)

    M3->>M1: Đọc DomainInvariant đã duyệt (INV-BILL-04)
    M3->>M3: Chạy fast-check + Z3 + Stryker trên diff (tách khỏi test AI)
    M3->>G: Ghi VerificationArtifact + MutationRun (mutationScore = 0.58)
    M3-->>Dev: CHẶN PR! Báo surviving mutant bỏ qua trường hợp partial refund kép
    Dev->>MCP: Gọi verigraph_explain_proof_failure(evidenceHash)
    MCP-->>Dev: Trả minimal counterexample để sửa đúng logic
    Dev->>M2: Push commit vá lỗi (PR #412 rev 2)
    M3->>G: Re-verify -> mutationScore = 0.91, verdict = PASS

    M3-->>M4: Trigger shadow simulation cho contract thanh toán
    M4->>M4: Chạy ephemeral sandbox (migration dry-run + traffic replay ẩn danh)
    M4->>G: Ghi ShadowSimulation (breakingDiffs = 0, p95 delta = +3ms)
    M4-->>Dev: Cho phép Merge PR #412

    PROD->>M5: 3. Deploy -> OTel/Sentry phát hiện drift tỷ lệ timeout webhook
    M5->>G: Ghi RuntimeSignal + IncidentRecord (INC-892) -> liên kết PR #412
    M5->>M1: Emit regression.invariant.drafted ("Idempotent webhook retry <= 3s")
    M1->>G: Lưu DomainInvariant mới ở trạng thái proposed
    Note over M1,Dev: Tech Lead duyệt -> invariant active chặn tái diễn ở mọi PR sau
```

---

## 4. Tech Stack Tối ưu theo Nguyên tắc Library-First

Nguyên tắc chọn công nghệ: **tự xây duy nhất lõi đồ thị ngữ nghĩa, orchestration flywheel, anti-self-grading proof policy và UX trải nghiệm** — toàn bộ parsing, verification math, mutation, sandbox isolation, telemetry và routing AI đều tái sử dụng thư viện chuẩn trưởng thành.

| Lớp Kiến trúc | Lựa chọn Khuyến nghị | Lý do & Nguyên tắc Library-First (KHÔNG tự viết gì) |
| :--- | :--- | :--- |
| **Frontend (Web Studio)** | React 19 / Next.js (App Router), TypeScript, Tailwind CSS, **React Flow (`@xyflow/react`)** + **ELK.js**, **Yjs** (CRDT multiplayer spec), TanStack Query | Không tự viết canvas layout engine hay thuật toán CRDT đồng bộ spec; dùng ELK.js tự động bố cục đồ thị Blast-Radius và Yjs cho Intent Canvas. |
| **Backend & Orchestration** | TypeScript (Node.js 22+ / Fastify hoặc Hono) + **Python 3.12 worker** (FastAPI cho Z3/Hypothesis/libcst), **`@modelcontextprotocol/sdk`**, **pg-boss** (MVP) → **Temporal** (Scale) | Không tự viết giao thức MCP hay durable workflow engine; dùng `pg-boss` chạy ngay trên PostgreSQL ở MVP để giảm 1 dịch vụ hạ tầng. |
| **Graph, Vector & Storage** | **PostgreSQL 16+** + **`pgvector`** + `JSONB` + Recursive CTEs, **S3/R2-compatible Object Storage** (lưu artifact/logs lớn) | Tránh vận hành song song Neo4j + Pinecone + Postgres ở giai đoạn đầu; giữ trọn ACID, RLS multi-tenancy và chi phí tối ưu. |
| **AST & Contract Parsing** | **`tree-sitter`** (đa ngôn ngữ), **`ts-morph`** (TypeScript type-aware call graph), **`libcst`** / Python `ast`, **`@apidevtools/swagger-parser`**, **Zod / Pydantic** introspectors | Không bao giờ dùng regex để parse mã nguồn hay dùng LLM để trích xuất import/call graph xác định. |
| **Behavioral & Mutation Proof** | **`fast-check`** (TS property-based), **`Hypothesis`** (Python property-based), **`z3-solver`** (SMT constraint checks), **`Stryker Mutator`** (TS), **`mutmut`** (Python), **`Schemathesis`** (OpenAPI contract fuzzing), **`Playwright`** (chỉ dùng cho luồng E2E có chọn lọc) | Không tự viết mutant generator hay constraint solver; tận dụng hệ sinh thái formal & mutation testing đã kiểm chứng. |
| **Shadow Sandbox Isolation** | MVP: **Rootless Docker** + `seccomp` + `--network=none` / isolated proxy; Production: **E2B** hoặc **Firecracker microVMs** / **gVisor** | Không chạy code PR chưa tin cậy trực tiếp trên host container; microVM đảm bảo cô lập kernel cấp phần cứng và cold start nhanh *(ước tính <150–300ms với Firecracker snapshot)*. |
| **Telemetry & Drift Loop** | **OpenTelemetry SDK / Collector** (`OTLP`), Sentry/PagerDuty webhook adapters, **DuckDB** hoặc **TimescaleDB** (khi lưu lịch sử metric dài hạn) | Chuẩn hóa ingest theo OTel thay vì viết agent giám sát độc quyền. |
| **AI Model Routing & Guardrails** | **Vercel AI SDK** hoặc **LiteLLM Proxy** (đa nhà cung cấp: Anthropic/OpenAI/Gemini/self-hosted), **Tiktoken / provider token meters**, **Gitleaks** (redaction trước khi gọi LLM) | Tránh vendor lock-in; dễ định tuyến theo độ khó, áp quota/fallback và đáp ứng Zero Data Retention (ZDR). |
| **Testing & Observability nội bộ** | Vitest, Pytest, OpenTelemetry tracing nội bộ của chính VeriGraph, structured logging (`pino`) | Đảm bảo dogfooding và giám sát chính xác chi phí/độ trễ từng bước trong verification pipeline. |

---

## 5. Kiến trúc Bảo mật, Phân quyền, Multi-tenancy & Kiểm soát Chi phí AI

### 5.1 Multi-tenancy & Bảo mật Dữ liệu Mã nguồn

- **Cô lập dữ liệu tầng DB:** Mọi bảng dữ liệu nghiệp vụ bắt buộc mang `tenant_id` và áp **PostgreSQL Row-Level Security (RLS)** theo session context (`app.current_tenant_id`). Query thiếu tenant context tự động trả rỗng.
- **Tối thiểu quyền truy cập Repo (Least Privilege):** Tích hợp qua **GitHub App** với installation token ngắn hạn (hết hạn sau 1 giờ), chỉ xin quyền cần thiết (`contents:read`, `pull_requests:read/write`, `checks:write`). Không lưu SSH key dài hạn hay Personal Access Token của người dùng.
- **Phân loại dữ liệu & Redaction:** Trước khi sinh vector embedding hoặc gửi snippet cho LLM, pipeline chạy **secret/PII scrubber** (`gitleaks` rules + pattern redact cho API keys, tokens, emails, `.env`).
- **Sẵn sàng Air-Gap / BYOC (Bring Your Own Cloud):** Kiến trúc tách đôi rõ **Control Plane** (metadata đồ thị, RBAC, UI, chính sách invariant) và **Data/Runner Plane** (AST worker, ephemeral sandbox, raw source code). Khách hàng enterprise có thể triển khai Runner Plane ngay trong VPC của họ để mã nguồn thô không bao giờ rời hạ tầng nội bộ; kết hợp hợp đồng LLM **Zero Data Retention (ZDR)** hoặc endpoint model nội bộ (vLLM/Bedrock/Vertex private).
- **Mã hóa:** TLS 1.3 in-transit; AES-256 at-rest với envelope encryption theo tenant (KMS) cho các artifact chứa dữ liệu nhạy cảm.

### 5.2 Phân quyền RBAC & Quản trị Invariant

| Vai trò | Đọc Đồ thị & Proof | Đề xuất Invariant (`proposed`) | Duyệt / Sửa / Hủy Invariant (`approved`) | Chạy Verification / Sandbox | Bypass PR Gate |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `viewer` | Có | Không | Không | Không | Không |
| `developer` | Có | Có | Không (trừ scope team được ủy quyền) | Có | Không |
| `tech_lead` / `reviewer` | Có | Có | Có | Có | Có (ghi lý do bắt buộc vào `domain_events`) |
| `security_admin` | Có | Có | Có (toàn bộ tenant) | Có | Có (kèm audit trail) |
| `coding_agent` (MCP) | Có (theo repo token) | **Có (chỉ `proposed`)** | **CẤM** | Có (trong quota) | **CẤM** |

> Mọi thao tác bypass PR gate của `tech_lead` hoặc `security_admin` đều phát sinh bản ghi bất biến trong `domain_events`, phục vụ kiểm toán tuân thủ (SOC 2 / ISO 27001).

### 5.3 Cô lập Egress trong Ephemeral Sandbox

- Mặc định **deny-all outbound network** (`--network=none` ở Docker / iptables/nftables ở microVM).
- Khi chạy integration/shadow simulation cần gọi dependency, traffic chỉ đi qua **deterministic mock proxy** nội bộ hoặc local test container trong cùng network namespace.
- Filesystem gốc read-only, giới hạn cứng cgroups (ví dụ bản MVP *(ước tính)*: `2 vCPU`, `4 GB RAM`, `wall-clock timeout 120s`), tự động hủy toàn bộ volume ngay khi thu thập xong `evidence_hash`.

### 5.4 Kiểm soát Chi phí AI & Token Guardrails

1. **Deterministic-First Funnel:** AST parse, call graph diff, schema check, `fast-check`/`Hypothesis` và `Stryker`/`mutmut` chạy trước. Ước tính *(giả định)* khoảng 60%–75% thao tác phân tích PR có thể hoàn tất hoặc loại bỏ nhánh không liên quan trước khi gọi mô hình lớn.
2. **AST-Diff Content-Addressed Caching:** Mỗi `CodeEntity` có `ast_hash` (SHA-256 trên AST chuẩn hóa, bỏ qua whitespace/comment). Nếu PR chỉ đổi format hoặc sửa file khác, kết quả trích xuất & invariant liên quan được lấy trực tiếp từ cache.
3. **Model Tiering (Định tuyến mô hình theo độ khó):**
   - *Tier 0 (Miễn phí / Deterministic):* `tree-sitter`, `ts-morph`, SQL CTE traversal, schema diff.
   - *Tier 1 (Small/Fast Model):* phân loại ý định PR, tóm tắt blast-radius đơn giản, redact check, xếp hạng ưu tiên mutant.
   - *Tier 2 (Frontier Reasoning Model):* tổng hợp `DomainInvariant` từ spec mơ hồ, giải thích failure phức tạp đa dịch vụ, đề xuất Regression Invariant từ sự cố production.
4. **Hard Token & Compute Budgets:** Áp trần token và số phút sandbox cho từng PR, từng repo và từng tháng theo `tenants.monthly_token_budget` *(ước tính tham khảo ở gói Pro: ~0.08–0.25 USD chi phí LLM + sandbox cho mỗi PR trung bình sau caching, cần đo đạc thực tế trên pilot)*. Khi chạm ngưỡng 80% cảnh báo admin; chạm 100% hạ xuống chế độ deterministic-only thay vì tạo hóa đơn đột biến.

---

## 6. Lộ trình Tiến hóa Kiến trúc

Theo đúng triết lý phát triển thực dụng: **chạy được sạch sẽ trên 1 Docker Compose trong Hackathon/MVP**, nhưng ranh giới Bounded Context và schema dữ liệu ngay từ ngày đầu sẵn sàng mở rộng lên Enterprise mà không phải viết lại lõi.

| Hạng mục | Giai đoạn 1: MVP Hackathon *(Tuần 1–6, ước tính)* | Giai đoạn 2: Design Partner / Growth *(Tháng 3–9, ước tính)* | Giai đoạn 3: Production Enterprise *(Tháng 9–24+, ước tính)* |
| :--- | :--- | :--- | :--- |
| **Hình thái triển khai** | Modular Monolith (1 Node/TS API + 1 Python verification worker) chạy qua **Docker Compose** local / single VM. | Tách Control Plane & Worker Fleet (Kubernetes / Fly / ECS), autoscaling workers theo queue depth. | Multi-region Control Plane + **BYOC / Air-Gapped Runner Plane** trong VPC khách hàng. |
| **Lõi Đồ thị & Lưu trữ** | 1 PostgreSQL 16+ (`pgvector` + `JSONB` + Recursive CTEs + `domain_events`). | Postgres Primary + Read Replica + Timescale/partitioning cho `domain_events` và `RuntimeSignal`. | Hybrid: PostgreSQL làm nguồn chân lý ACID + read-optimized graph store chuyên dụng (chỉ thêm khi vượt ngưỡng độ trễ bên dưới). |
| **Queue & Orchestration** | `pg-boss` chạy chung trên PostgreSQL (ít thành phần vận hành). | Redis + BullMQ hoặc **Temporal Cloud/Self-hosted** cho durable verification workflows dài. | Multi-tenant Temporal clusters với priority queues (blocking PR ưu tiên hơn background drift scan). |
| **Sandbox Runtime** | Rootless Docker cô lập trên host riêng (`--network=none`, timeout cứng 120s *(ước tính)*). | **E2B** hoặc **Firecracker microVM pool** warm snapshot (<300ms boot *(ước tính)*). | Dedicated Firecracker fleet theo vùng & theo tenant cao cấp, GPU/CPU pooling cho monorepo lớn. |
| **Phạm vi Module** | Wedge: **M2 + M3 + MCP Bridge** (TypeScript & Python, GitHub PR). | Bổ sung **M1 (Intent Canvas)** + **M4 (Contract Simulator)** + **M5 MVP** (Sentry/OTel webhook cơ bản). | Đầy đủ 5 module khép kín, hỗ trợ Go/Java/Rust, enterprise SSO/SAML, SCIM, audit export. |
| **Tuân thủ & Bảo mật** | GitHub App least-privilege, RLS, secret redaction cơ bản. | SSO/OIDC, audit logs bất biến xuất SIEM, SOC 2 Type I readiness. | SOC 2 Type II, ISO 27001, KMS BYOK (Bring Your Own Key), ZDR mặc định. |

### 6.1 Ngưỡng Kích hoạt Nâng cấp Kiến trúc (Migration Triggers)

| Tín hiệu / Ngưỡng đo *(giả định)* | Quyết định nâng cấp tương ứng |
| :--- | :--- |
| Truy vấn blast-radius (3–5 hops) đạt p95 `> 150ms` trên repo `> 100.000` nodes | Bổ sung read-optimized graph cache hoặc Apache AGE / Neo4j replica (vẫn giữ Postgres làm nguồn ghi chính). |
| Khối lượng verification PR đồng thời `> 50` job/phút | Di chuyển từ `pg-boss` sang Temporal + pool Firecracker/E2B microVM tách biệt. |
| Thời gian chạy mutation trên PR diff vượt p95 `> 90s` | Áp selective mutation sampling theo độ rủi ro của M2 + incremental mutant cache theo `ast_hash`. |
| Khách hàng yêu cầu mã nguồn không rời mạng nội bộ | Bật chế độ BYOC Runner Plane (đã tách interface qua Outbox/RPC từ kiến trúc ngày 1). |
| `domain_events` vượt `> 50 triệu` dòng | Range-partition theo tháng + archive cold partitions sang Parquet trên S3/R2 (truy vấn bằng DuckDB khi audit). |
