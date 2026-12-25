import { useState, type FormEvent } from "react";
import { BookOpen, GitBranch, Plus } from "lucide-react";
import { crewApi } from "../api.js";
import type {
  Department,
  DigitalAgent,
  SopDocument,
} from "../../shared/types.js";

interface SopStudioProps {
  sops: SopDocument[];
  agents: DigitalAgent[];
  onRefresh: (notice?: string) => Promise<void>;
  onError: (msg: string) => void;
}

const DEPARTMENTS: Department[] = [
  "Support",
  "Revenue Ops",
  "Finance",
  "Engineering",
  "Procurement",
];

export function SopStudio({ sops, agents, onRefresh, onError }: SopStudioProps) {
  const [selectedId, setSelectedId] = useState<string>(sops[0]?.id ?? "");
  const [showCreate, setShowCreate] = useState(false);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);

  // Create fields
  const [code, setCode] = useState("");
  const [title, setTitle] = useState("");
  const [department, setDepartment] = useState<Department>("Support");
  const [content, setContent] = useState("");
  const [clausesRaw, setClausesRaw] = useState("");
  const [author, setAuthor] = useState("Elena Voss");

  // Publish revision fields
  const [revContent, setRevContent] = useState("");
  const [revClausesRaw, setRevClausesRaw] = useState("");
  const [revChangeNote, setRevChangeNote] = useState("");
  const [revAuthor, setRevAuthor] = useState("Tomasz Nowak");
  const [revBoundIds, setRevBoundIds] = useState<string[]>([]);

  const selected = sops.find((s) => s.id === selectedId) ?? sops[0];
  const latestVersion = selected?.versions[selected.versions.length - 1];

  function beginEditRevision(sop: SopDocument) {
    const latest = sop.versions[sop.versions.length - 1];
    setRevContent(latest?.content ?? "");
    setRevClausesRaw((latest?.clauses ?? []).join("\n"));
    setRevChangeNote("");
    setRevBoundIds([...sop.boundAgentIds]);
    setEditing(true);
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    const clauses = clausesRaw
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);
    if (clauses.length === 0) {
      onError("Add at least one SOP rule clause (one per line).");
      return;
    }
    setBusy(true);
    try {
      const created = await crewApi.createSop({
        code: code.trim(),
        title: title.trim(),
        department,
        content: content.trim(),
        clauses,
        author: author.trim(),
        boundAgentIds: [],
      });
      setSelectedId(created.id);
      setShowCreate(false);
      setCode("");
      setTitle("");
      setContent("");
      setClausesRaw("");
      await onRefresh(`Published ${created.code} v1 into Company Memory.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to create SOP");
    } finally {
      setBusy(false);
    }
  }

  async function handlePublishRevision(e: FormEvent) {
    e.preventDefault();
    if (!selected) return;
    const clauses = revClausesRaw
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);
    if (clauses.length === 0) {
      onError("Add at least one rule clause.");
      return;
    }
    setBusy(true);
    try {
      const updated = await crewApi.publishSopVersion(selected.id, {
        content: revContent.trim(),
        clauses,
        author: revAuthor.trim(),
        changeNote: revChangeNote.trim(),
        boundAgentIds: revBoundIds,
      });
      setEditing(false);
      await onRefresh(
        `Published immutable revision ${updated.code} v${updated.currentVersion}.`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to publish SOP revision");
    } finally {
      setBusy(false);
    }
  }

  function toggleBoundAgent(agentId: string) {
    setRevBoundIds((prev) =>
      prev.includes(agentId) ? prev.filter((id) => id !== agentId) : [...prev, agentId]
    );
  }

  return (
    <section>
      <div className="page-header">
        <div>
          <div className="page-eyebrow">Module 02 · Living Memory</div>
          <h1 className="page-title">Company Memory & SOP Studio</h1>
          <p className="page-desc">
            Author, bind, and publish versioned operating procedures. Every edit creates an
            immutable revision (<span className="mono">v1 → v2 → v3</span>) recorded in the audit vault.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            setShowCreate((v) => !v);
            setEditing(false);
          }}
        >
          <Plus size={14} /> {showCreate ? "Cancel" : "New SOP"}
        </button>
      </div>

      {showCreate && (
        <form className="panel" onSubmit={handleCreate}>
          <div className="panel-header">
            <h2 className="panel-title">Create Versioned SOP</h2>
          </div>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="sop-code">Code</label>
              <input
                id="sop-code"
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="SOP-LEGAL-004"
              />
            </div>
            <div className="field">
              <label htmlFor="sop-title">Title</label>
              <input
                id="sop-title"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Vendor NDA Review Checklist"
              />
            </div>
            <div className="field">
              <label htmlFor="sop-dept">Department</label>
              <select
                id="sop-dept"
                value={department}
                onChange={(e) => setDepartment(e.target.value as Department)}
              >
                {DEPARTMENTS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="sop-author">Author</label>
              <input
                id="sop-author"
                required
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
              />
            </div>
          </div>
          <div className="field" style={{ marginTop: 12 }}>
            <label htmlFor="sop-content">Policy Summary</label>
            <textarea
              id="sop-content"
              rows={2}
              required
              value={content}
              onChange={(e) => setContent(e.target.value)}
            />
          </div>
          <div className="field" style={{ marginTop: 12 }}>
            <label htmlFor="sop-clauses">Rule Clauses (one per line)</label>
            <textarea
              id="sop-clauses"
              rows={3}
              required
              value={clausesRaw}
              onChange={(e) => setClausesRaw(e.target.value)}
              placeholder={"Verify governing law clause.\nEscalate unlimited indemnity caps."}
            />
          </div>
          <button
            type="submit"
            className="btn btn-primary"
            style={{ marginTop: 12 }}
            disabled={busy}
          >
            Publish v1
          </button>
        </form>
      )}

      <div className="split-2">
        <div className="panel">
          <div className="panel-header">
            <h2 className="panel-title">SOP Registry ({sops.length})</h2>
          </div>
          <div style={{ display: "grid", gap: 8 }}>
            {sops.map((sop) => (
              <button
                key={sop.id}
                type="button"
                onClick={() => {
                  setSelectedId(sop.id);
                  setEditing(false);
                }}
                style={{
                  textAlign: "left",
                  border:
                    selected?.id === sop.id
                      ? "1px solid var(--ink)"
                      : "1px solid var(--border)",
                  borderLeft:
                    selected?.id === sop.id
                      ? "3px solid var(--accent)"
                      : "1px solid var(--border)",
                  background:
                    selected?.id === sop.id ? "var(--surface)" : "var(--surface-subtle)",
                  borderRadius: "var(--radius-sm)",
                  padding: "10px 12px",
                  cursor: "pointer",
                  display: "grid",
                  gap: 4,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                  <span className="mono" style={{ fontSize: 11, fontWeight: 600 }}>
                    {sop.code}
                  </span>
                  <span className="tag verified">v{sop.currentVersion}</span>
                </div>
                <div style={{ fontWeight: 600, fontSize: 13.5 }}>{sop.title}</div>
                <div className="mono" style={{ fontSize: 10.5, color: "var(--ink-muted)" }}>
                  {sop.department} · {sop.boundAgentIds.length} bound agent(s) · {sop.versions.length} revision(s)
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="panel">
          {selected && latestVersion ? (
            <>
              <div className="panel-header">
                <div>
                  <div className="mono" style={{ fontSize: 11, color: "var(--accent)" }}>
                    {selected.code} · Active v{selected.currentVersion}
                  </div>
                  <h2 className="panel-title">{selected.title}</h2>
                </div>
                {!editing && (
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => beginEditRevision(selected)}
                  >
                    <GitBranch size={12} /> Publish v{selected.currentVersion + 1}
                  </button>
                )}
              </div>

              {editing ? (
                <form onSubmit={handlePublishRevision} style={{ display: "grid", gap: 10 }}>
                  <div className="field">
                    <label htmlFor="rev-content">Updated Policy Text</label>
                    <textarea
                      id="rev-content"
                      rows={3}
                      required
                      value={revContent}
                      onChange={(e) => setRevContent(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="rev-clauses">Rule Clauses (one per line)</label>
                    <textarea
                      id="rev-clauses"
                      rows={4}
                      required
                      value={revClausesRaw}
                      onChange={(e) => setRevClausesRaw(e.target.value)}
                    />
                  </div>
                  <div className="form-grid">
                    <div className="field">
                      <label htmlFor="rev-author">Author</label>
                      <input
                        id="rev-author"
                        required
                        value={revAuthor}
                        onChange={(e) => setRevAuthor(e.target.value)}
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="rev-note">Change Note</label>
                      <input
                        id="rev-note"
                        required
                        value={revChangeNote}
                        onChange={(e) => setRevChangeNote(e.target.value)}
                        placeholder="Tightened refund review clause"
                      />
                    </div>
                  </div>
                  <div className="field">
                    <label>Bind Digital Teammates</label>
                    <div className="tag-row">
                      {agents.map((a) => {
                        const checked = revBoundIds.includes(a.id);
                        return (
                          <button
                            key={a.id}
                            type="button"
                            className={`btn btn-sm ${checked ? "btn-verified" : ""}`}
                            onClick={() => toggleBoundAgent(a.id)}
                          >
                            {a.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
                    <button type="submit" className="btn btn-primary" disabled={busy}>
                      Commit Immutable v{selected.currentVersion + 1}
                    </button>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => setEditing(false)}
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              ) : (
                <div style={{ display: "grid", gap: 12 }}>
                  <p style={{ color: "var(--ink-secondary)" }}>{latestVersion.content}</p>
                  <div>
                    <div className="nav-section-label" style={{ paddingLeft: 0 }}>
                      Active Guardrail Clauses
                    </div>
                    <ol style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 5 }}>
                      {latestVersion.clauses.map((clause, i) => (
                        <li key={`${selected.id}-${i}`} style={{ fontSize: 12.5 }}>
                          {clause}
                        </li>
                      ))}
                    </ol>
                  </div>
                  <div>
                    <div className="nav-section-label" style={{ paddingLeft: 0 }}>
                      Immutable Version History
                    </div>
                    <div style={{ display: "grid", gap: 6 }}>
                      {[...selected.versions].reverse().map((ver) => (
                        <div
                          key={ver.version}
                          style={{
                            border: "1px solid var(--border)",
                            borderRadius: "var(--radius-sm)",
                            padding: "8px 10px",
                            background: "var(--surface-subtle)",
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              fontSize: 11,
                            }}
                            className="mono"
                          >
                            <strong>
                              <BookOpen size={11} style={{ verticalAlign: "-1px" }} /> v{ver.version} · {ver.author}
                            </strong>
                            <span style={{ color: "var(--ink-muted)" }}>
                              {ver.publishedAt.slice(0, 10)}
                            </span>
                          </div>
                          <div style={{ fontSize: 12, color: "var(--ink-secondary)", marginTop: 3 }}>
                            {ver.changeNote}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="empty-state">Select an SOP document to inspect version history.</div>
          )}
        </div>
      </div>
    </section>
  );
}
