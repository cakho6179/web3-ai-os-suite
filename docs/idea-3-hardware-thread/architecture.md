# Kiến trúc Hệ thống — BoardThread / HardwareOS

> **Định vị sản phẩm:** Cyber-Physical Hardware–Firmware–BOM Digital-Thread Workspace — nền tảng đồ thị sống hợp nhất yêu cầu tuân thủ, sơ đồ nguyên lý (schematic), mã nguồn firmware (C/C++/Rust/DTS), thông số/errata trong datasheet PDF, dữ liệu chuỗi cung ứng trực tiếp và tri thức đo kiểm từ phòng lab/HIL.
>
> **Ghi chú minh bạch dữ liệu:** Các số liệu ngành (ngân sách prototyping, NRE, trượt tiến độ, respin PCB, desync EE/FW, chi phí linh kiện, lead time, tỷ lệ thất bại pilot robotics) là **dữ liệu thực chứng 2025–2026** đã kiểm chứng. Mọi con số về hiệu năng mục tiêu, SLA, dung lượng lưu trữ, chi phí vận hành, giá bán hoặc timeline phát triển đều được gắn nhãn *(ước tính)* hoặc *(giả định)*. Tên linh kiện/trang PDF trong kịch bản minh họa luồng end-to-end được gắn nhãn *(ví dụ minh họa)*.

---

## 1. Tổng quan Kiến trúc Hệ thống & Nguyên tắc Thiết kế

### 1.1 Bối cảnh bài toán & Yêu cầu kiến trúc cốt lõi

Bốn điểm nghẽn thực chứng định hình trực tiếp kiến trúc của BoardThread:

1. **Chi phí sai sót phần cứng rất lớn:** Hoạt động prototyping, sửa lỗi thiết kế và làm lại phần cứng chiếm **42%–43% tổng ngân sách dự án** *(dữ liệu IEEE/sản xuất)*; chi phí NRE cho thiết bị điện tử phức tạp dao động **150K USD đến trên 1 triệu USD** trước sản xuất hàng loạt. Hơn **60%** đội phần cứng trượt tiến độ nghiêm trọng do thiếu xác minh số sớm; mỗi lỗi mạch (như thiếu trở kéo lên I2C, sai trình tự cấp nguồn PMIC, nhiễu RF) kéo theo **respin mạch PCB mất 3–6 tuần**.
2. **Đứt gãy Hardware–Firmware (Desync):** Khoảng **30% tổng thời gian phát triển** bị kẹt ở giai đoạn ghép nối và bring-up do kỹ sư điện tử (EE) và firmware (FW) trao đổi bằng file PDF sơ đồ mạch rời rạc.
3. **Trôi BOM (BOM Drift) & Rủi ro vòng đời:** Lựa chọn linh kiện quyết định tới **60% chi phí vòng đời sản phẩm**, trong khi lead time linh kiện từng vọt lên tới **32 tuần**.
4. **Quy mô rủi ro triển khai:** Ở cấp vĩ mô *(McKinsey)*, khoảng **87% dự án robotics** thất bại không vượt qua giai đoạn pilot, với chi phí chìm trung bình khoảng **2.3 triệu USD** mỗi dự án.

Kiến trúc phải vượt qua giới hạn của các công cụ rời rạc (point-tools):
- Khác **Quilter / DeepPCB** (chỉ tự động hóa đi dây PCB layout sau khi schematic đã chốt).
- Khác **Flux.ai / siliXon / Cherry Blossom** (gợi ý mạch đơn giản, yếu ở xác minh vật lý/nhiệt/tuân thủ và đồng bộ firmware sâu).
- Khác **Violet Labs** (middleware đồng bộ metadata kiểu Zapier giữa CAD/PLM/ERP, chưa suy luận sâu nội dung bảng pin-mux/errata trong datasheet hay code C/Rust).
- Khác **Altium 365 / Siemens Teamcenter / PTC Windchill** (kho lưu trữ tài liệu nặng nề, không hiểu ngữ nghĩa ràng buộc điện áp, timing và driver firmware).

### 1.2 Nguyên tắc Clean Architecture, DDD & Library-First

- **Domain-Driven Design (DDD):** Tách biệt rạch ròi 6 bounded contexts: `DigitalThreadCore`, `RequirementsCompliance`, `HardwareFirmwareContract`, `DatasheetPhysicsAuditor`, `SupplyChainSimulator`, và `LabKnowledgeLoop`. Ngôn ngữ miền (ubiquitous language) nhất quán xuyên suốt schema DB, domain events, API và UI.
- **Clean Architecture Dependency Rule:** Lớp lõi (`domain/` entities, value objects, invariants) hoàn toàn không phụ thuộc vào framework web, ORM hay LLM provider. Lớp `application/` định nghĩa use cases và ports (repository/solver/extractor/distributor interfaces). Lớp `infrastructure/` triển khai adapters (PostgreSQL, MinIO, DigiKey API, Docling, Z3, vLLM/LLM gateway).
- **Quy ước đặt tên theo miền:** Tuyệt đối tránh thư mục/module chung chung (`utils`, `helpers`, `common`, `shared`). Sử dụng tên theo năng lực nghiệp vụ: `NetlistContractReconciler`, `DatasheetConstraintNormalizer`, `Z3ElectricalRuleSolver`, `DropInImpactSimulator`, `FirmwareDriverPatchGenerator`, `CitationBoundsVerifier`.
- **Library-First:** Ưu tiên thư viện mã nguồn mở chín muồi cho parse KiCad, parse C/DTS, trích xuất PDF, giải SMT, hiển thị đồ thị và PDF highlight; chỉ tự viết mã ở logic miền cốt lõi (canonical schema, cầu nối hai chiều schematic–firmware, deterministic rule pack và pipeline provenance không bịa nguồn).

### 1.3 Sơ đồ Kiến trúc Tổng thể (`flowchart LR`)

```mermaid
flowchart LR
    subgraph EXT["Nguồn Dữ liệu & Công cụ Ngoài"]
        CAD["CAD & BOM (KiCad, Altium, CSV)"]
        GIT["Git Firmware (C/C++, Rust, Zephyr DTS, STM32 .ioc)"]
        PDF["Datasheet & Errata PDF (100-1.000+ trang)"]
        DIST["Nhà phân phối (DigiKey, Mouser, Octopart)"]
        LAB["Thiết bị Lab & HIL (Logic Analyzer, Scope, JTAG/CI)"]
    end

    subgraph ADP["Ingestion & Anti-Corruption Adapters"]
        CAD_A["CAD Netlist Adapter (kiutils / kicad-cli)"]
        FW_A["Firmware AST Adapter (tree-sitter, DTS, .ioc)"]
        PDF_A["PDF Structural Pipeline (Docling, PyMuPDF, VLM)"]
        DIST_A["Distributor Feed Adapter (REST/GraphQL)"]
        LAB_A["Telemetry Adapter (CSV/JSON/VCD)"]
    end

    subgraph CORE["Lõi Đồ thị Sống: Digital Thread Core"]
        GRAPH["Canonical Hardware Graph (Component-Signal-Constraint)"]
        BUS["Domain Event Bus (Outbox Pattern)"]
        PROV["Provenance & Citation Store (Page + BBox + SHA-256)"]
    end

    subgraph MODS["5 Module Composable (Cross-Module Flywheel)"]
        M1["M1: Requirements & Compliance Graph"]
        M2["M2: Schematic-Pinout-Firmware Contract Engine"]
        M3["M3: Datasheet Pre-Flight Physics & Errata Auditor"]
        M4["M4: Supply-Chain Lifecycle & Drop-In Simulator"]
        M5["M5: Lab/HIL Telemetry & Tribal Knowledge Loop"]
    end

    subgraph ENG["Deterministic & AI Reasoning Layer"]
        Z3["Rule Engine & SMT Solver (Z3 + Python/Pint)"]
        LLM["Grounded LLM Gateway (Giải thích & Sinh PR có trích dẫn)"]
    end

    subgraph UI["Presentation & Collaboration Layer"]
        WEB["Workspace UI (React Flow Graph, PDF BBox Viewer, PR Diff)"]
        PR["GitHub/GitLab App (Auto PR & CI Checks)"]
    end

    CAD --> CAD_A
    GIT --> FW_A
    PDF --> PDF_A
    DIST --> DIST_A
    LAB --> LAB_A

    CAD_A <--> GRAPH
    FW_A <--> GRAPH
    PDF_A --> PROV
    PDF_A --> GRAPH
    DIST_A --> GRAPH
    LAB_A --> GRAPH

    GRAPH <--> M1
    GRAPH <--> M2
    GRAPH <--> M3
    GRAPH <--> M4
    GRAPH <--> M5

    M1 <--> BUS
    M2 <--> BUS
    M3 <--> BUS
    M4 <--> BUS
    M5 <--> BUS

    M3 <--> Z3
    M2 <--> Z3
    M4 <--> Z3
    M1 <--> Z3
    PROV --> LLM
    Z3 --> LLM

    GRAPH --> WEB
    PROV --> WEB
    M2 --> PR
    M4 --> PR
    WEB --> M1
    WEB --> M5
```

### 1.4 Kiến trúc phân tầng theo Clean Architecture

```mermaid
graph TD
    UI["Presentation Layer (React Flow, PDF Highlighter, REST/tRPC API)"]
    APP["Application Layer (Use Cases, Event Handlers, Ports)"]
    DOM["Domain Layer (Entities, Value Objects, Invariants, Domain Events)"]
    INFRA["Infrastructure Layer (PostgreSQL+pgvector, MinIO, Z3, Docling, DigiKey, LLM)"]

    UI --> APP
    APP --> DOM
    INFRA --> APP
    INFRA --> DOM
```

- **Quy tắc phụ thuộc một chiều:** `Domain` không import SQL, HTTP hay SDK AI. Mọi tác vụ giải ràng buộc, đọc PDF hay gọi API nhà phân phối đều đi qua port interface (ví dụ `ElectricalSolverPort`, `DatasheetExtractorPort`, `DistributorCatalogPort`, `GitPullRequestPort`).
- **Tác dụng thực tế:** Dễ dàng thay đổi từ LLM đám mây sang vLLM nội bộ trong triển khai air-gapped hoặc bổ sung adapter Altium/Teamcenter mà không chạm vào bất kỳ invariant nào của đồ thị phần cứng.

---

## 2. Thiết kế Lõi Đồ thị Sống (Canonical Hardware Digital-Thread Schema)

Đồ thị sống đóng vai trò "nguồn sự thật duy nhất" (single source of truth) có phiên bản (`revision_id`), kết nối mọi thực thể kỹ thuật, vật lý, phần mềm, thương mại và đo kiểm.

### 2.1 Danh mục Node Types

| Node Type | Bounded Context sở hữu | Ý nghĩa nghiệp vụ | Thuộc tính cốt lõi (`props` JSONB) | Khóa định danh tự nhiên |
| :--- | :--- | :--- | :--- | :--- |
| `Requirement` / `ComplianceRule` | M1 | Yêu cầu chức năng, an toàn, tiêu chuẩn (RoHS, REACH, CE/FCC, UL, nhiệt độ công nghiệp, độ tin cậy) | `rule_code`, `standard`, `predicate_expr`, `severity`, `verification_method`, `mandatory` | `project_id + rule_code` |
| `Subsystem` | Core | Khối chức năng logic (Power Management, Sensor Hub, RF/BLE, Motor Drive, Compute) | `name`, `owner_role`, `target_power_mw`, `target_cost_usd`, `envelope_temp_c` | `project_id + slug` |
| `Component` / `MPN` | Core / M4 | Linh kiện đặt trên BOM (`RefDes` như `U3`, `R12`) gắn với Manufacturer Part Number cụ thể | `ref_des`, `mpn`, `manufacturer`, `package`, `value`, `tolerance`, `qty`, `dnp`, `tier` | `revision_id + ref_des` |
| `SchematicPin` / `Net` | M2 | Chân vật lý của linh kiện (`pin_number`, `pin_name`) và đường mạng tín hiệu (`I2C1_SDA`, `SPI_CS_IMU`) | `kind` (`PIN` hoặc `NET`), `pin_num`, `pin_name`, `electrical_type`, `protocol`, `pull_resistor_ohm`, `bus_speed_hz` | `revision_id + ref_des:pin_num` / `net_name` |
| `PowerRail` | M2 / M3 | Miền cấp nguồn (`VDD_3V3`, `VBAT`, `VDDIO_1V8`) kèm thông số định mức và thứ tự bật | `nominal_v`, `min_v`, `max_v`, `max_current_ma`, `seq_order`, `ramp_ms`, `ripple_max_mv`, `source_ref_des` | `revision_id + rail_name` |
| `FirmwarePinConfig` / `DriverSymbol` | M2 | Khai báo pin-mux/alias trong DTS/IOC/header và hàm/hằng thanh ghi trong driver C/C++/Rust | `repo_path`, `line_start`, `line_end`, `symbol_name`, `config_mode`, `i2c_addr_hex`, `reg_map_hash`, `ast_hash` | `repo_commit + repo_path + symbol_name` |
| `DatasheetFact` / `ErrataEntry` | M3 | Sự thật kỹ thuật trích xuất có trích dẫn (Absolute Max, Operating Range, Pin-Mux, Timing) hoặc lỗi silicon | `fact_kind`, `metric_name`, `min_val`, `typ_val`, `max_val`, `unit`, `condition_expr`, `errata_id`, `workaround`, `confidence_score`, `review_status` | `datasheet_sha256 + fact_key` |
| `VendorOffer` / `LifecycleState` | M4 | Dữ liệu giá, tồn kho, lead time, MOQ, vòng đời (`ACTIVE`, `NRND`, `LTB`, `EOL`, `OBSOLETE`) | `distributor`, `sku`, `lifecycle`, `stock_qty`, `lead_time_weeks`, `unit_price_tiers`, `currency`, `rohs_status`, `fetched_at` | `mpn + distributor + fetched_at_bucket` |
| `LabMeasurement` / `DefectLesson` | M5 | Dữ liệu đo kiểm bench/HIL (waveform summary, rail ripple, nhiệt độ) và bài học lỗi thiết kế (tribal knowledge) | `test_run_id`, `metric`, `measured_value`, `unit`, `pass_fail`, `symptom`, `root_cause`, `fix_summary`, `applicable_pattern` | `project_id + record_id` |

### 2.2 Danh mục Edge Types (Quan hệ có hướng)

| Edge Type | Nguồn → Đích | Cardinality | Ngữ nghĩa miền & ràng buộc |
| :--- | :--- | :--- | :--- |
| `PART_OF` | `Component` / `Subsystem` → `Subsystem` | N:1 | Cấu trúc phân cấp vật lý/chức năng |
| `REALIZES` | `Subsystem` / `Component` / `PowerRail` → `Requirement` | N:M | Thực thể đáp ứng yêu cầu hoặc chuẩn tuân thủ |
| `EXPOSES_PIN` | `Component` → `SchematicPin` | 1:N | Linh kiện có tập chân vật lý tương ứng footprint/symbol |
| `CONNECTS_TO_NET` | `SchematicPin` → `Net` | N:1 | Chân linh kiện nối vào net điện cụ thể |
| `POWERS_RAIL` | `Component` → `PowerRail` | N:M | PMIC/LDO/Buck cấp năng lượng cho rail |
| `CONSUMES_RAIL` | `Component` / `SchematicPin` → `PowerRail` | N:M | Chân nguồn/IO lấy điện áp tham chiếu từ rail |
| `BINDS_FIRMWARE_PIN` | `SchematicPin` / `Net` ↔ `FirmwarePinConfig` | 1:N | Ràng buộc hai chiều giữa pin/net phần cứng và cấu hình pin-mux/alias trong DTS/IOC |
| `CONFIGURED_BY_DRIVER` | `Component` → `DriverSymbol` | 1:N | Linh kiện được điều khiển bởi driver/struct thanh ghi C/C++/Rust |
| `CONSTRAINED_BY_FACT` | `Component` / `SchematicPin` / `PowerRail` → `DatasheetFact` | N:M | Áp dụng giới hạn vật lý/điện từ datasheet gốc |
| `AFFECTED_BY_ERRATA` | `Component` → `ErrataEntry` | N:M | Silicon revision chịu ảnh hưởng bởi errata của hãng |
| `OFFERED_AS` | `Component` → `VendorOffer` | 1:N | Tồn kho, giá theo bậc số lượng, vòng đời của MPN |
| `REPLACES_DROP_IN` | `VendorOffer` / `Component` → `Component` | N:M | Ứng viên thay thế (pin-to-pin hoặc kèm chuyển đổi driver/passive) kèm `compatibility_score` |
| `VIOLATES_RULE` | Any Node → `Requirement` / `DatasheetFact` | N:M | Kết quả thất bại từ Deterministic Rule / Z3 Solver |
| `MEASURED_ON` | `LabMeasurement` → `Net` / `PowerRail` / `Component` | N:1 | Gắn số đo thực tế từ thiết bị lab/HIL vào đúng điểm mạch |
| `MITIGATED_BY_LESSON` | `VIOLATES_RULE` / `DefectLesson` → `Component` / `Net` | N:M | Phản hồi bài học phòng lab ngăn lặp lại lỗi ở revision sau |

### 2.3 Sơ đồ Thực thể Quan hệ Tầng Lưu trữ (`erDiagram`)

```mermaid
erDiagram
    TENANTS ||--o{ PROJECTS : owns
    PROJECTS ||--o{ REVISIONS : versions
    REVISIONS ||--o{ THREAD_NODES : contains
    REVISIONS ||--o{ THREAD_EDGES : links
    THREAD_NODES ||--o{ THREAD_EDGES : source_or_target
    DOCUMENTS ||--o{ PROVENANCE_SPANS : contains_bboxes
    PROVENANCE_SPANS ||--o{ CITATIONS : referenced_by
    THREAD_NODES ||--o{ CITATIONS : grounded_by
    THREAD_EDGES ||--o{ CITATIONS : grounded_by
    REVISIONS ||--o{ AUDIT_FINDINGS : produces
    AUDIT_FINDINGS ||--o{ CITATIONS : proves_with
    AUDIT_FINDINGS ||--o{ HUMAN_SIGNOFFS : reviewed_by
    TENANTS ||--o{ DOMAIN_OUTBOX_EVENTS : emits
```

### 2.4 Tầng Lưu trữ Thực tế (PostgreSQL 16 + `pgvector` + JSONB + MinIO/S3)

Lý do chọn **PostgreSQL + `pgvector` + JSONB** thay vì tách riêng Neo4j + Pinecone ở giai đoạn đầu *(giả định thiết kế)*:
- Một giao dịch ACID duy nhất bao trùm cả cập nhật node/edge, phát event qua Outbox Pattern và ghi audit trail.
- `RLS` (Row-Level Security) của PostgreSQL bảo vệ cách ly multi-tenant ở mức engine.
- Truy vấn đệ quy (`WITH RECURSIVE`) đáp ứng tốt đồ thị bảng mạch 1K–50K nodes/revision *(ước tính)* mà không tốn chi phí vận hành cụm graph DB riêng.
- Các tài liệu lớn (datasheet PDF 1.000 trang, `.kicad_sch`, BOM CSV, file waveform `.vcd`/`.csv`, ảnh chụp trang PDF đã render) lưu trên **MinIO / S3**, chỉ giữ metadata, URI và `sha256` trong PostgreSQL.

#### SQL DDL Cốt lõi

```sql
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS vector;

-- 1. Cách ly multi-tenant & quản lý revision
CREATE TABLE tenants (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name            TEXT NOT NULL,
    tier            TEXT NOT NULL CHECK (tier IN ('FREE','PRO','TEAM','ENTERPRISE','AIRGAPPED')),
    monthly_token_budget BIGINT NOT NULL DEFAULT 5000000,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE projects (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id),
    slug            TEXT NOT NULL,
    name            TEXT NOT NULL,
    classification  TEXT NOT NULL DEFAULT 'CONFIDENTIAL', -- INTERNAL | CONFIDENTIAL | ITAR_CONTROLLED
    UNIQUE (tenant_id, slug)
);

CREATE TABLE revisions (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id),
    project_id      UUID NOT NULL REFERENCES projects(id),
    rev_tag         TEXT NOT NULL,           -- e.g. 'rev-c', git commit sha
    kicad_sha256    TEXT,
    fw_commit_sha   TEXT,
    parent_rev_id   UUID REFERENCES revisions(id),
    status          TEXT NOT NULL DEFAULT 'DRAFT', -- DRAFT | AUDITING | APPROVED | RELEASED
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (project_id, rev_tag)
);

-- 2. Kho tài liệu nguồn (object storage pointer + dedup hash)
CREATE TABLE documents (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID REFERENCES tenants(id), -- NULL = public manufacturer catalog cache
    visibility      TEXT NOT NULL CHECK (visibility IN ('PUBLIC_CATALOG','TENANT_PRIVATE')),
    doc_kind        TEXT NOT NULL CHECK (doc_kind IN ('DATASHEET_PDF','ERRATA_PDF','KICAD_SCH','BOM_CSV','FW_SOURCE','LAB_WAVEFORM')),
    mpn             TEXT,
    manufacturer    TEXT,
    title           TEXT NOT NULL,
    sha256          TEXT NOT NULL,
    page_count      INT,
    object_uri      TEXT NOT NULL,           -- s3://boardthread-docs/scope/sha256.pdf
    extracted_at    TIMESTAMPTZ,
    UNIQUE (visibility, tenant_id, sha256)
);

-- 3. Bảng provenance spans lưu tọa độ bounding box trên trang PDF
CREATE TABLE provenance_spans (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id     UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    page_number     INT NOT NULL CHECK (page_number >= 1),
    table_id        TEXT,                    -- e.g. 'Table 4-2'
    section_path    TEXT,                    -- e.g. 'Section 4.3 > Electrical Characteristics'
    -- Tọa độ chuẩn hóa [0.0 .. 1.0] theo góc trên-trái để render độc lập DPI
    bbox_x0         REAL NOT NULL,
    bbox_y0         REAL NOT NULL,
    bbox_x1         REAL NOT NULL,
    bbox_y1         REAL NOT NULL,
    raw_excerpt     TEXT NOT NULL,
    excerpt_sha256  TEXT NOT NULL,
    extractor_ver   TEXT NOT NULL,           -- e.g. 'docling-2.x+pymupdf'
    confidence      REAL NOT NULL CHECK (confidence BETWEEN 0 AND 1),
    embedding       vector(1024),            -- semantic search grounding
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_prov_doc_page ON provenance_spans (document_id, page_number);
CREATE INDEX idx_prov_embed_hnsw ON provenance_spans USING hnsw (embedding vector_cosine_ops);

-- 4. Lõi Đồ thị Sống: thread_nodes & thread_edges
CREATE TABLE thread_nodes (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID REFERENCES tenants(id), -- NULL allowed only for PUBLIC_CATALOG DatasheetFact/Errata
    revision_id     UUID REFERENCES revisions(id) ON DELETE CASCADE,
    visibility      TEXT NOT NULL DEFAULT 'TENANT_PRIVATE' CHECK (visibility IN ('PUBLIC_CATALOG','TENANT_PRIVATE')),
    node_type       TEXT NOT NULL CHECK (node_type IN (
        'REQUIREMENT','SUBSYSTEM','COMPONENT','SCHEMATIC_PIN','NET',
        'POWER_RAIL','FIRMWARE_PIN_CONFIG','DRIVER_SYMBOL',
        'DATASHEET_FACT','ERRATA_ENTRY','VENDOR_OFFER','LAB_MEASUREMENT','DEFECT_LESSON'
    )),
    canonical_key   TEXT NOT NULL,
    label           TEXT NOT NULL,
    props           JSONB NOT NULL DEFAULT '{}'::jsonb,
    embedding       vector(1024),
    review_status   TEXT NOT NULL DEFAULT 'AUTO_EXTRACTED'
                    CHECK (review_status IN ('AUTO_EXTRACTED','HUMAN_VERIFIED','DISPUTED','SUPERSEDED')),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, revision_id, node_type, canonical_key)
);

CREATE INDEX idx_nodes_rev_type ON thread_nodes (revision_id, node_type);
CREATE INDEX idx_nodes_props_gin ON thread_nodes USING gin (props jsonb_path_ops);

CREATE TABLE thread_edges (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id),
    revision_id     UUID NOT NULL REFERENCES revisions(id) ON DELETE CASCADE,
    edge_type       TEXT NOT NULL CHECK (edge_type IN (
        'PART_OF','REALIZES','EXPOSES_PIN','CONNECTS_TO_NET','POWERS_RAIL',
        'CONSUMES_RAIL','BINDS_FIRMWARE_PIN','CONFIGURED_BY_DRIVER',
        'CONSTRAINED_BY_FACT','AFFECTED_BY_ERRATA','OFFERED_AS',
        'REPLACES_DROP_IN','VIOLATES_RULE','MEASURED_ON','MITIGATED_BY_LESSON'
    )),
    src_node_id     UUID NOT NULL REFERENCES thread_nodes(id) ON DELETE CASCADE,
    dst_node_id     UUID NOT NULL REFERENCES thread_nodes(id) ON DELETE CASCADE,
    props           JSONB NOT NULL DEFAULT '{}'::jsonb,
    confidence      REAL NOT NULL DEFAULT 1.0 CHECK (confidence BETWEEN 0 AND 1),
    UNIQUE (revision_id, edge_type, src_node_id, dst_node_id)
);

CREATE INDEX idx_edges_src ON thread_edges (revision_id, src_node_id, edge_type);
CREATE INDEX idx_edges_dst ON thread_edges (revision_id, dst_node_id, edge_type);

-- 5. Bảng citations nối node/edge/finding tới đúng span PDF hoặc dòng code
CREATE TABLE citations (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID REFERENCES tenants(id),
    target_kind     TEXT NOT NULL CHECK (target_kind IN ('NODE','EDGE','AUDIT_FINDING')),
    target_id       UUID NOT NULL,
    span_id         UUID REFERENCES provenance_spans(id) ON DELETE RESTRICT,
    code_ref_uri    TEXT,                    -- e.g. 'git://repo@sha/drivers/imu.c#L42-L67'
    verification    TEXT NOT NULL DEFAULT 'PENDING' CHECK (verification IN ('PENDING','MATCHED','STALE','REJECTED')),
    CHECK (span_id IS NOT NULL OR code_ref_uri IS NOT NULL)
);

CREATE INDEX idx_citations_target ON citations (target_kind, target_id);

-- 6. Audit Findings, Human Sign-off & Transactional Outbox
CREATE TABLE audit_findings (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id),
    revision_id     UUID NOT NULL REFERENCES revisions(id) ON DELETE CASCADE,
    rule_id         TEXT NOT NULL,           -- e.g. 'PHY-I2C-PULLUP-001', 'FW-PINMUX-CONFLICT-004'
    solver_engine   TEXT NOT NULL CHECK (solver_engine IN ('Z3_SMT','DETERMINISTIC_RULE','CONTRACT_DIFF','SUPPLY_SIM','HIL_DRIFT')),
    severity        TEXT NOT NULL CHECK (severity IN ('BLOCKER','CRITICAL','WARNING','INFO')),
    status          TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','WAIVED','RESOLVED','FALSE_POSITIVE')),
    title           TEXT NOT NULL,
    proof_payload   JSONB NOT NULL,          -- Z3 counterexample / AST diff / BOM delta
    summary_md      TEXT NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE human_signoffs (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id),
    finding_id      UUID NOT NULL REFERENCES audit_findings(id) ON DELETE CASCADE,
    reviewer_id     UUID NOT NULL,
    decision        TEXT NOT NULL CHECK (decision IN ('APPROVE_FIX','WAIVE_WITH_RISK','CONFIRM_FACT','REJECT')),
    rationale       TEXT NOT NULL,
    signature_hash  TEXT NOT NULL,
    signed_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE domain_outbox_events (
    id              BIGSERIAL PRIMARY KEY,
    tenant_id       UUID NOT NULL REFERENCES tenants(id),
    revision_id     UUID REFERENCES revisions(id),
    event_type      TEXT NOT NULL,
    payload         JSONB NOT NULL,
    published_at    TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Bật Row-Level Security bảo vệ cách ly tuyệt đối theo tenant
ALTER TABLE projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE thread_nodes ENABLE ROW LEVEL SECURITY;
ALTER TABLE thread_edges ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_findings ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation_nodes ON thread_nodes
    USING (
        visibility = 'PUBLIC_CATALOG'
        OR tenant_id = current_setting('app.tenant_id', true)::uuid
    );
```

#### TypeScript Domain Interfaces (Minh họa DDD Ports & Entities)

```ts
export type ThreadNodeType =
  | 'REQUIREMENT'
  | 'SUBSYSTEM'
  | 'COMPONENT'
  | 'SCHEMATIC_PIN'
  | 'NET'
  | 'POWER_RAIL'
  | 'FIRMWARE_PIN_CONFIG'
  | 'DRIVER_SYMBOL'
  | 'DATASHEET_FACT'
  | 'ERRATA_ENTRY'
  | 'VENDOR_OFFER'
  | 'LAB_MEASUREMENT'
  | 'DEFECT_LESSON';

export type ReviewStatus = 'AUTO_EXTRACTED' | 'HUMAN_VERIFIED' | 'DISPUTED' | 'SUPERSEDED';

export interface BoundingBoxNormalized {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

export interface ProvenanceCitation {
  readonly citationId: string;
  readonly documentId: string;
  readonly pageNumber: number;
  readonly tableId?: string;
  readonly bbox: BoundingBoxNormalized;
  readonly rawExcerpt: string;
  readonly excerptSha256: string;
  readonly codeRefUri?: string;
  readonly verification: 'PENDING' | 'MATCHED' | 'STALE' | 'REJECTED';
}

export interface ThreadNode<TProps extends Record<string, unknown> = Record<string, unknown>> {
  readonly id: string;
  readonly tenantId: string | null;
  readonly revisionId: string | null;
  readonly visibility: 'PUBLIC_CATALOG' | 'TENANT_PRIVATE';
  readonly nodeType: ThreadNodeType;
  readonly canonicalKey: string;
  readonly label: string;
  readonly props: TProps;
  readonly reviewStatus: ReviewStatus;
  readonly citations: readonly ProvenanceCitation[];
}

export interface ElectricalConstraintFactProps extends Record<string, unknown> {
  readonly factKind: 'ABS_MAX' | 'OPERATING_RANGE' | 'PIN_MUX' | 'TIMING' | 'THERMAL' | 'POWER_SEQ';
  readonly metricName: string;
  readonly minVal: number | null;
  readonly typVal: number | null;
  readonly maxVal: number | null;
  readonly unit: string;
  readonly conditionExpr: string;
  readonly confidenceScore: number;
}

export interface DeterministicAuditFinding {
  readonly id: string;
  readonly revisionId: string;
  readonly ruleId: string;
  readonly solverEngine: 'Z3_SMT' | 'DETERMINISTIC_RULE' | 'CONTRACT_DIFF' | 'SUPPLY_SIM' | 'HIL_DRIFT';
  readonly severity: 'BLOCKER' | 'CRITICAL' | 'WARNING' | 'INFO';
  readonly title: string;
  readonly proofPayload: Readonly<Record<string, unknown>>;
  readonly mandatoryCitations: readonly ProvenanceCitation[];
}

export interface DigitalThreadEvent {
  readonly eventId: string;
  readonly tenantId: string;
  readonly revisionId: string;
  readonly eventType:
    | 'RequirementUpdated'
    | 'ComplianceRuleViolated'
    | 'SchematicNetlistIngested'
    | 'FirmwareAstSynced'
    | 'PinoutContractMismatchDetected'
    | 'FirmwarePatchDrafted'
    | 'DatasheetFactsVerified'
    | 'PreFlightAuditCompleted'
    | 'ComponentLifecycleChanged'
    | 'DropInCandidateSimulated'
    | 'BomImpactApproved'
    | 'LabMeasurementIngested'
    | 'DefectLessonCaptured';
  readonly emittedAt: string;
  readonly correlationId: string;
  readonly payload: Readonly<Record<string, unknown>>;
}

export interface ElectricalSolverPort {
  verifyRevisionConstraints(revisionId: string, rulePacks: readonly string[]): Promise<readonly DeterministicAuditFinding[]>;
}

export interface FirmwareDriverPatchPort {
  proposePatchBranch(input: {
    readonly repoUrl: string;
    readonly baseCommit: string;
    readonly findingIds: readonly string[];
    readonly unifiedDiff: string;
    readonly prTitle: string;
    readonly citationMarkdown: string;
  }): Promise<{ readonly prUrl: string; readonly commitSha: string }>;
}
```

---

## 3. Đặc tả 5 Module Composable & Cơ chế Kết hợp Chéo (Cross-Module Flywheel)

### 3.1 Tổng hợp Input / Output / Domain Events của 5 Module

| Module | Input chính | Output chính | Events lắng nghe | Events phát ra |
| :--- | :--- | :--- | :--- | :--- |
| **M1: Requirements & Compliance Constraint Graph** | Tài liệu yêu cầu, ngưỡng ngân sách/công suất/nhiệt độ, bộ chuẩn RoHS/REACH/EMC/UL | Đồ thị ràng buộc khả kiểm (`Requirement` nodes), ma trận truy vết (traceability matrix), cờ pass/fail tuân thủ | `ComponentLifecycleChanged`, `BomImpactApproved`, `PreFlightAuditCompleted`, `DefectLessonCaptured` | `RequirementUpdated`, `ComplianceRuleViolated` |
| **M2: Schematic–Pinout–Firmware Bi-Directional Contract Engine** | `.kicad_sch` / netlist JSON, Git firmware (`C/C++`, `Rust`, Zephyr `.dts`, STM32 `.ioc`) | Bảng ánh xạ pin-net-driver 2 chiều, báo cáo lệch hợp đồng EE/FW, bản vá Pull Request cho DTS/header/driver | `SchematicNetlistIngested`, `FirmwareAstSynced`, `DropInCandidateSimulated`, `PreFlightAuditCompleted` | `PinoutContractMismatchDetected`, `FirmwarePatchDrafted` |
| **M3: Datasheet-Grounded Pre-Flight Physics & Errata Auditor** | PDF datasheet & errata, netlist & power rails từ M2, ràng buộc từ M1, bài học lỗi từ M5 | Chứng minh lỗi tất định (Z3/rule proof), mức độ nghiêm trọng, trích dẫn bounding box đúng trang PDF | `SchematicNetlistIngested`, `DatasheetFactsVerified`, `DropInCandidateSimulated`, `RequirementUpdated` | `PreFlightAuditCompleted` |
| **M4: Live Supply-Chain/Lifecycle & Drop-In Replacement Impact Simulator** | BOM CSV/graph MPN, feed REST/GraphQL DigiKey/Mouser/Octopart, ngân sách BOM từ M1 | Cảnh báo `NRND`/`EOL`/`LTB`/lead-time spike, danh sách chip thay thế xếp hạng theo pin-compat + điện + giá + rủi ro firmware | `SchematicNetlistIngested`, `RequirementUpdated`, `PreFlightAuditCompleted` | `ComponentLifecycleChanged`, `DropInCandidateSimulated`, `BomImpactApproved` |
| **M5: Lab Bench/HIL Telemetry & Tribal Knowledge Loop** | File đo Logic Analyzer/Oscilloscope/JTAG CSV, log CI `pytest-embedded`, ghi chú debug bring-up | Đối chiếu đo thực tế vs thông số dự báo (`expected vs measured`), `DefectLesson` tái sử dụng làm rule mới cho M1/M3 | `PreFlightAuditCompleted`, `FirmwarePatchDrafted`, `BomImpactApproved` | `LabMeasurementIngested`, `DefectLessonCaptured` |

### 3.2 Cơ chế Kết hợp Chéo (Cross-Module Flywheel)

Sức mạnh không nằm ở từng module đơn lẻ mà ở **vòng lặp khép kín liên hoàn**:
1. **Phòng ngừa trước khi làm mạch (Shift-Left):** M1 truyền ngưỡng nhiệt/tuân thủ sang M3; M2 đồng bộ tức thì mọi thay đổi chân MCU từ KiCad sang diff kiểm tra driver C/DTS trước khi nhấn "order PCB".
2. **Đóng vòng khi chuỗi cung ứng biến động:** M4 phát hiện EOL hoặc lead time tăng vọt → tự kích hoạt M3 xác minh điện áp/errata chip thay thế → tự kích hoạt M2 tính toán chi phí/patch driver firmware → tự kích hoạt M1 cập nhật RoHS/chi phí BOM.
3. **Trí nhớ tổ chức tích lũy (Data Moat):** M5 bắt sai lệch thực tế trên bàn lab (ví dụ sụt áp rail khi khởi động Wi-Fi/motor) → chuyển hóa thành `DefectLesson` + deterministic rule tùy biến cho M3/M1 → **revision sau và dự án mới của công ty không bao giờ lặp lại cùng một lần respin 3–6 tuần**.

### 3.3 Kiến trúc Zero-Hallucination Provenance Pipeline

Đây là thành phần sống còn để kỹ sư EE/FW tin tưởng hệ thống. **Mọi khẳng định vật lý, điện áp, chân pin hoặc errata đều bị cấm phát sinh trực tiếp từ trí nhớ tham số của LLM.**

```mermaid
flowchart LR
    S1["Stage 1: Structural PDF Extraction (Docling + PyMuPDF + VLM Verify)"]
    S2["Stage 2: Canonical Constraint Normalization (Units + Confidence + Human Sign-off)"]
    S3["Stage 3: Deterministic Symbolic & SMT Solver (Z3 + Python Engineering Rules)"]
    S4["Stage 4: Grounded LLM Synthesis (Giải thích & Sinh PR + Citation Verifier)"]

    OUT["Kết quả Kiểm định & PR (100% gắn trang PDF / BBox / Proof)"]

    S1 --> S2
    S2 -->|"Gate: confidence >= ngưỡng hoặc Human Verified"| S3
    S3 -->|"Chỉ facts & counterexample đã chứng minh"| S4
    S4 -->|"CitationBoundsVerifier kiểm tra SHA-256 & span_id"| OUT
    S4 -.->|"Từ chối nếu thiếu citation hợp lệ"| S3
```

1. **Stage 1 — Trích xuất cấu trúc PDF (`Docling` / `Marker` / `pdfplumber` + `PyMuPDF` + VLM verification):**
   - Bóc tách tách biệt bảng pin-mux, bảng `Absolute Maximum Ratings`, `Recommended Operating Conditions`, `I2C/SPI Timing`, và danh mục `Silicon Errata`.
   - Với bảng phức tạp (merged cells, footnote điều kiện nhiệt độ, biểu đồ power-up sequence), kích hoạt kiểm chứng chéo bằng VLM trên ảnh crop của đúng trang PDF để đối chiếu chuỗi số, dấu âm, và đơn vị (`mA` vs `uA`, `kOhm` vs `Ohm`).
   - Ghi lại `page_number`, `table_id`, `bbox_x0..y1` (chuẩn hóa `[0..1]`), `raw_excerpt` và `excerpt_sha256` vào bảng `provenance_spans`.
2. **Stage 2 — Chuẩn hóa Ràng buộc Canonical (`DatasheetConstraintNormalizer`):**
   - Chuyển đổi sang đơn vị chuẩn SI bằng thư viện `Pint` (ví dụ `3.3 V`, `100 nF`, `4.7 kOhm`, `400 kHz`).
   - Lưu rõ miền điều kiện `condition_expr` (ví dụ `Ta = -40..85 degC, VDD = 1.8 V`).
   - Gán `confidence_score` dựa trên mức đồng thuận giữa text extractor + table parser + VLM check. Mọi fact `ABS_MAX`, `PIN_MUX` hoặc `ERRATA` có `confidence < 0.90` *(ngưỡng giả định ban đầu)* bắt buộc chuyển sang hàng đợi `HUMAN_VERIFIED` sign-off trước khi được phép chặn build/tapeout.
3. **Stage 3 — Bộ giải Tất định Symbolic / Rule & SMT (`Z3ElectricalRuleSolver`):**
   - **Không dùng LLM để tính toán hay đoán đúng/sai mạch điện.**
   - Biểu diễn mạch dưới dạng ràng buộc toán học/logic trong `z3-solver` và luật Python tất định:
     - **Voltage domain compatibility:** `V_oh_min(tx) >= V_ih_min(rx)` và `V_rail_max <= AbsMax(pin) * derating_factor` (ví dụ `0.80` hoặc `0.85`).
     - **I2C pull-up bounds:** kiểm tra tồn tại trở kéo lên trên net `SDA/SCL` và xác minh `R_p` nằm giữa `R_min = (V_dd - V_ol_max) / I_ol` và `R_max = t_r / (0.8473 * C_bus)` theo chuẩn I2C Fast-Mode/Standard-Mode.
     - **Pin-mux exclusivity:** với mỗi `MCU_PIN`, tổng số hàm ngoại vi gán ở DTS/IOC không được vượt quá 1; chức năng yêu cầu (`SPI_MISO`, `UART_TX`, `ADC`) phải nằm trong tập hợp lệ của bảng pin-mux datasheet.
     - **Power sequencing DAG:** kiểm tra thứ tự bật/tắt rail thỏa bất đẳng thức `t_enable(rail_A) + margin <= t_enable(rail_B)` theo yêu cầu PMIC/MCU (tránh latch-up/back-powering).
     - **Thermal derating:** `Tj = Ta_max + P_diss * R_theta_ja <= Tj_max * margin`.
     - **Errata matching:** so khớp `silicon_revision` + `peripheral_mode` với điều kiện kích hoạt của `ErrataEntry`.
   - Xuất `proof_payload` dạng có thể tái lập 100% (reproducible counterexample).
4. **Stage 4 — Tầng Tổng hợp LLM Có Neo Nguồn (`GroundedExplanationComposer` & `FirmwareDriverPatchGenerator`):**
   - LLM chỉ nhận `DeterministicAuditFinding` + `proof_payload` + `raw_excerpt` đã có `span_id`.
   - Nhiệm vụ giới hạn ở 3 việc: (a) diễn giải ngôn ngữ kỹ sư súc tích cho finding, (b) gợi ý câu truy vấn chéo/câu hỏi cho reviewer, (c) sinh unified diff tối thiểu cho driver C/DTS kèm unit test check.
   - `CitationBoundsVerifier` chạy hậu kiểm tự động: mọi nhận định kỹ thuật đều phải mang `[cite:span_id]` tồn tại và khớp `excerpt_sha256`; phát hiện bất kỳ con số lạ nào không xuất hiện trong `proof_payload` hoặc `raw_excerpt` thì hủy bản nháp và trả về báo cáo structured proof thuần túy.

### 3.4 Kịch bản End-to-End Xuyên suốt 5 Module (`sequenceDiagram`)

> *Lưu ý:* Kịch bản dưới đây sử dụng tên linh kiện, mã địa chỉ và số trang PDF ***(ví dụ minh họa)*** để diễn giải đúng luồng dữ liệu kỹ thuật xuyên suốt 5 module.

```mermaid
sequenceDiagram
    autonumber
    actor ENG as EE / FW Lead
    participant DIST as DigiKey / Octopart API
    participant M4 as M4: Supply-Chain & Drop-In
    participant M3 as M3: Datasheet Pre-Flight (Z3)
    participant M2 as M2: Schematic-FW Contract
    participant M1 as M1: Requirements & Compliance
    participant GIT as GitHub / GitLab Repo
    participant M5 as M5: Lab / HIL Telemetry

    DIST-->>M4: Feed status: IMU "BMI270" (U3) chuyển EOL/LTB, lead time tăng (ví dụ minh họa)
    M4->>M4: Truy vấn ứng viên package LGA-14 cùng footprint & lọc tồn kho > 10.000 pcs
    M4->>M3: Emit DropInCandidateSimulated ("ICM-42688-P", ví dụ minh họa)

    M3->>M3: Stage 1-2: Trích/lấy public cache Datasheet PDF (trang VDDIO, I2C, Errata)
    M3->>M3: Stage 3 (Z3 Solver): Kiểm VDDIO=1.8V, Pull-up I2C 4.7kOhm, dòng đỉnh & Errata rev
    M3-->>M4: Pass điện áp 1.8V-3.3V kèm citation BBox (vd. trang 14, Bảng 3-1) + cảnh báo Errata SPI/I2C
    M3->>M2: Emit PreFlightAuditCompleted (phát hiện thay đổi I2C addr & WHO_AM_I register)

    M2->>M2: So AST C/Zephyr DTS của driver U3 với bảng thanh ghi chip mới
    M2->>M2: Phát hiện sai khác addr (0x68->0x69), WHO_AM_I (0x24->0x47) & thứ tự init (ví dụ minh họa)
    M2->>GIT: Mở Draft PR cập nhật Zephyr DTS overlay, driver C & bảng thanh ghi (kèm trích dẫn PDF)

    M4->>M1: Emit BomImpactApproved (yêu cầu tái đánh giá giá BOM & tuân thủ)
    M1->>M1: Tính lại delta giá BOM (+0.38 USD/unit, ví dụ minh họa) & kiểm chuẩn RoHS 3 / REACH
    M1-->>ENG: Báo cáo hợp nhất: Pass điện + Pass RoHS + Delta BOM + Link Draft PR

    ENG->>GIT: Review trích dẫn BBox PDF, phê duyệt Human Sign-off & merge PR
    M5->>M5: Nhận log HIL bring-up (self-test IMU, noise floor, dòng tiêu thụ thực đo)
    M5->>M1: Lưu DefectLesson/VerificationRecord vào Digital Thread cho các revision sau
```

---

## 4. Tech Stack Tối ưu (Library-First)

| Tầng hệ thống | Công nghệ / Thư viện đề xuất | Lý do lựa chọn (Library-First) |
| :--- | :--- | :--- |
| **Frontend Workspace** | React 19, TypeScript, Vite/Next.js, Tailwind CSS, Zustand | Tốc độ phát triển cao, hệ sinh thái trực quan hóa mạnh; tương thích tốt với các app web hiện đại |
| **Đồ thị & Schematic Viewer** | `@xyflow/react` (React Flow) + `elkjs` (auto-layout) | Hỗ trợ custom node (IC/Rail/FW Symbol), edge có nhãn ràng buộc, highlight đường dẫn impact và zoom mượt hàng nghìn node |
| **PDF Citation Highlighter** | `pdfjs-dist` (`react-pdf`) + lớp SVG overlay | Render trực tiếp đúng trang PDF gốc và vẽ bounding box chính xác theo tọa độ chuẩn hóa `[0..1]` |
| **Code & BOM Diff View** | `@monaco-editor/react` (DiffEditor) | Trải nghiệm diff mã C/DTS/BOM chuyên nghiệp như IDE, nhúng trực tiếp review citation |
| **Backend API & Orchestrator** | TypeScript (Fastify/NestJS) cho Core API + Python 3.12 (FastAPI) cho Ingestion/Solver Worker | Tận dụng thế mạnh kiểu dữ liệu web/Git/RBAC của TS và hệ sinh thái PDF/Z3/CAD cực mạnh của Python |
| **KiCad / CAD Parsing** | `kiutils` (Python S-expression parser), `kicad-cli` (`sch export netlist` / `bom`), `sexpdata` | Đọc chuẩn xác `.kicad_sch` / `.kicad_pcb` / `.kicad_pro` mà không tự viết parser S-expression từ đầu |
| **Firmware Parsing** | `tree-sitter` (`tree-sitter-c`, `tree-sitter-cpp`, `tree-sitter-rust`), Zephyr `dtlib` (từ `zephyrproject-rtos`), parser `.ioc` INI (Python `configparser`) | Phân tích AST bền vững ngay cả với mã nhúng dùng macro phức tạp, không phụ thuộc regex mong manh |
| **PDF Extraction & Grounding** | `Docling` (IBM), `PyMuPDF` (`fitz`), `pdfplumber`, fallback VLM qua structured schema cho bảng phức tạp | Giữ cấu trúc bảng pin-mux/electrical ratings và tọa độ bounding box gốc với chi phí thấp |
| **Deterministic Solver** | `z3-solver` (Microsoft Z3 SMT), `Pint` (chuẩn hóa đơn vị SI), `NetworkX` (DAG power sequencing) | Chứng minh toán học tất định, tái lập kết quả 100%, loại bỏ ảo giác số học |
| **Distributor API Adapters** | Adapter chuẩn `DistributorCatalogPort` cho **DigiKey API v4**, **Mouser Search API**, **Octopart/Nexar GraphQL** | Hỗ trợ fallback đa nguồn, cache TTL và kiểm soát rate limit (retry/circuit breaker bằng `cockatiel` / `tenacity`) |
| **Lưu trữ & Queue** | **PostgreSQL 16** + `pgvector` + JSONB, **MinIO** (dev/on-prem) / **S3** (cloud), **Redis** + BullMQ/Celery | Đơn giản vận hành (ít mảnh ghép hạ tầng), transactional ACID + RLS mạnh |
| **AI Model Routing & Guardrails** | `LiteLLM` proxy (hoặc gateway nội bộ) + `Pydantic`/`Zod` structured outputs + Prompt Caching | Định tuyến theo tầng: model nhỏ/rẻ cho phân loại/tóm tắt nhẹ, model suy luận mạnh cho sinh patch C/DTS phức tạp, local `vLLM`/`Ollama` cho bản air-gapped; cưỡng chế giới hạn token và schema JSON |
| **Observability & Audit** | OpenTelemetry, Prometheus/Grafana, structured JSON audit logs (immutable append-only) | Truy vết chi phí token theo tenant/dự án, thời gian chạy Z3 và lịch sử sign-off |

---

## 5. Kiến trúc Bảo mật, Phân quyền, Multi-tenancy & Kiểm soát Chi phí AI

Thiết kế phần cứng (schematic, stackup, firmware nhúng, giá thương lượng linh kiện) là tài sản trí tuệ (IP) nhạy cảm bậc nhất của doanh nghiệp sản xuất, robotics và quốc phòng.

### 5.1 Mô hình Cách ly Multi-tenancy & Phân quyền (RBAC/ABAC)

- **Cách ly tầng dữ liệu:** PostgreSQL Row-Level Security (RLS) bắt buộc trên mọi bảng private theo `app.tenant_id` (lấy từ JWT đã ký, không bao giờ tin tham số client). MinIO/S3 tách prefix + khóa mã hóa envelope KMS riêng theo tenant (`DEK` mỗi tenant, bọc bởi `KEK`).
- **Phân quyền theo Dự án & Revision (RBAC + Attribute):**
  - `VIEWER`: Xem đồ thị, PDF citations, báo cáo audit.
  - `EE_ENGINEER` / `FW_ENGINEER`: Upload revision mới, xác nhận sign-off thuộc miền của mình, đề xuất patch.
  - `LEAD_APPROVER`: Quyền `WAIVE_WITH_RISK` cho finding `CRITICAL`/`BLOCKER`, phê duyệt phát hành revision (`RELEASED`).
  - `SUPPLY_CHAIN`: Quyền truy cập giá thương lượng và phê duyệt thay đổi BOM.
  - `TENANT_ADMIN`: Quản lý khóa API distributor, token budget, SSO/SAML, export audit logs.
- **Bảo vệ mã nguồn & khóa bên thứ ba:** Token GitHub App tối thiểu quyền (chỉ tạo Draft PR, không auto-merge vào `main`), API key DigiKey/Mouser mã hóa AES-256-GCM tại rest.

### 5.2 Hai Tầng Bộ nhớ Đệm Datasheet (Chống Rò rỉ Chéo Giữa Khách hàng)

Đây là đòn bẩy then chốt để **vừa giảm 70%–90% chi phí parse PDF *(ước tính)*** vừa **không bao giờ rò rỉ thiết kế khách hàng**:

| Tầng Cache | Dữ liệu được phép lưu | Khóa định danh | Chia sẻ liên tenant? | Kiểm soát an toàn |
| :--- | :--- | :--- | :--- | :--- |
| **`PUBLIC_CATALOG` (Chia sẻ an toàn)** | Datasheet PDF công khai từ hãng (ST, TI, Nordic, Bosch), bảng `provenance_spans`, `DatasheetFact`, `ErrataEntry` đã kiểm chứng | `sha256` file PDF gốc + `mpn` công khai | **Có** (read-only) | Không lưu bất kỳ net name, RefDes, tần suất sử dụng, project ID hay tenant ID nào. Chỉ nạp vào cache công khai sau khi xác thực nguồn từ domain hãng hoặc chữ ký đối chiếu; không suy diễn ngược được ai đang dùng linh kiện đó |
| **`TENANT_PRIVATE` (Cách ly tuyệt đối)** | Schematic KiCad/Altium, BOM, tên net, code firmware, datasheet NDA/custom ASIC, giá thương lượng riêng, `LabMeasurement`, `DefectLesson` | `tenant_id + revision_id` | **Không bao giờ** | Bắt buộc RLS + mã hóa KMS riêng + gắn cờ `classification` (chặn gửi ra LLM đám mây nếu gắn `NO_EXTERNAL_EGRESS` hoặc `ITAR_CONTROLLED`) |

### 5.3 Kiến trúc Triển khai Air-Gapped / On-Prem (Quốc phòng & OEM)

Phục vụ trực tiếp xu hướng **AI cho air-gapped economy** (YC RFS 2025–2026) và khách hàng OEM/quốc phòng:
- Toàn bộ stack (API, Worker, PostgreSQL+`pgvector`, MinIO, Redis, Z3, Docling, UI) đóng gói thành Helm Chart / Docker Compose offline bundle có checksum và SBOM (CycloneDX).
- **Local Inference:** Thay thế LLM API đám mây bằng `vLLM` / `Ollama` chạy model mở trọng số (ví dụ họ Qwen/Llama code-instruct lượng tử hóa) ngay trên máy trạm/server GPU nội bộ của khách hàng; tắt hoàn toàn telemetry ra ngoài.
- **Gói cập nhật Datasheet ký số (Signed Catalog Bundles):** Định kỳ xuất bản snapshot `PUBLIC_CATALOG` (datasheet & errata mới) qua gói mã hóa/ký số GPG để quản trị viên nhập thủ công (sneakernet) vào mạng cô lập, kèm snapshot giá/vòng đời nhà phân phối định kỳ.

### 5.4 Kiểm soát Chi phí AI & Token Guardrails *(ước tính/giả định)*

1. **Deduplication trước khi gọi AI:** Tính `sha256` file PDF trước; nếu `DatasheetFact` đã nằm trong `PUBLIC_CATALOG`, chi phí trích xuất AI = **0 USD**.
2. **Ưu tiên thuật toán không dùng AI:** Parse KiCad, AST firmware, tra cứu DigiKey và chạy Z3 Solver đều tiêu tốn **0 token**.
3. **Crop-only VLM:** Chỉ gửi ảnh cắt đúng vùng bảng phức tạp có độ tin cậy thấp (`confidence < 0.85`), không gửi cả file PDF 500–1.000 trang vào mô hình đa phương thức.
4. **Hạn mức (Hard Caps):** Mỗi tenant/project có `monthly_token_budget` và `max_cost_per_audit_usd` *(ví dụ giả định: chặn tác vụ không khẩn cấp ở mức 0.50–2.00 USD/lượt audit sâu cho board mới chưa có cache)*; cảnh báo ở 80% và tự hạ cấp sang chế độ deterministic-only ở 100%.

---

## 6. Lộ trình Tiến hóa Kiến trúc

| Khía cạnh | Giai đoạn 1: MVP Hackathon (Tuần 1–6 *(ước tính)*) | Giai đoạn 2: Production Commercial (Tháng 3–9 *(ước tính)*) | Giai đoạn 3: Enterprise & Air-Gapped (Tháng 10–18 *(ước tính)*) |
| :--- | :--- | :--- | :--- |
| **Hình thái triển khai** | Modular Monolith (TypeScript API + Python Worker) qua **Docker Compose** cục bộ hoặc 1 VM cloud | Managed Cloud VPC tách worker autoscaling (extraction, Z3 solver, sync jobs), CI/CD tự động | Multi-region SaaS + **On-Prem / Air-Gapped Appliance** (Helm/K8s offline + local `vLLM`) |
| **Định dạng CAD & BOM** | Mở 100%: `KiCad .kicad_sch`, `kicad-cli` netlist, BOM CSV | Thêm **Altium Designer** (`.SchDoc`/Altium 365 API), EasyEDA Pro, Git-tracked BOM | Thêm **Cadence OrCAD/Allegro**, connector hai chiều **Teamcenter / Windchill / NetSuite ERP** |
| **Firmware & VCS** | GitHub repo (STM32 `.ioc` + C HAL, ESP32 ESP-IDF, Zephyr `.dts` cơ bản) | GitHub App & GitLab App đầy đủ, hỗ trợ **Rust Embedded** (`embedded-hal`, PAC/SVD files) | Tích hợp CI phần cứng nội bộ, monorepo đa board, tự động tạo regression tests |
| **Datasheet & Solver** | Pipeline Docling + PyMuPDF + VLM crop chọn lọc; ~15 rule điện/pin-mux/I2C/power cơ bản trong Z3 | Public catalog chia sẻ sẵn cho 500–2.000 MPN phổ biến *(mục tiêu)*; phân tích nhiệt/derating & errata sâu | Thư viện hàng chục nghìn MPN + gói cập nhật ký số cho mạng cô lập; rule pack tùy biến theo chuẩn doanh nghiệp |
| **Lab / HIL Loop** | Upload thủ công file CSV/JSON đo kiểm & ghi chú bài học `DefectLesson` | Webhook tích hợp `pytest-embedded`, Saleae Logic exports, board bring-up checklist | Automated HIL bench runners liên tục (JTAG/oscilloscope/thermal camera) khép kín tự động vào M1/M3 |
| **Tuân thủ & Audit** | Audit log cơ bản + Human Sign-off cho fact độ tin cậy thấp | SOC 2 Type II readiness, SSO/SAML, RBAC/RLS đầy đủ | Sẵn sàng quy trình kiểm toán **ITAR / ISO 26262 / DO-254**, chữ ký điện tử bất biến (immutable WORM ledger) |

### Đánh giá Rủi ro Kiến trúc & Điểm Cần Chú ý Khi Xây dựng

1. **Giới hạn hiện tại của parser PDF trên sơ đồ/timing diagram phi cấu trúc:** Giữ người kỹ sư trong vòng lặp (human sign-off) và **bắt buộc hiển thị ảnh crop gốc bên cạnh số liệu trích xuất** để tránh tin mù vào OCR.
2. **Sự khác biệt cấu trúc code firmware giữa các đội:** MVP không cố parse mọi framework C tùy biến; neo chặt vào các chuẩn khai báo tường minh (`STM32CubeMX .ioc`, `Zephyr DeviceTree .dts/.dtsi`, `ESP-IDF`/`gpio_num_t` và file header thanh ghi C tiêu chuẩn).
3. **Tính đồng nhất revision giữa KiCad & Firmware:** Luôn gắn mỗi bản audit vào bộ đôi `(kicad_sha256, fw_commit_sha)` bất biến; nếu một trong hai thay đổi, đánh dấu các citation/contract phụ thuộc sang trạng thái `STALE` thay vì hiển thị kết quả cũ gây nhầm lẫn nguy hiểm.
