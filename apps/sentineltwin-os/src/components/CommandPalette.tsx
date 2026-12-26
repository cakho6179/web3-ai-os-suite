import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  Command,
  Download,
  FileCode2,
  Flame,
  GitPullRequest,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";

export interface CommandPaletteAction {
  id: string;
  label: string;
  description: string;
  category: "Action" | "Navigation" | "Audit";
  shortcut?: string;
  tone?: "red" | "emerald" | "amber" | "steel";
  icon:
    | "shock"
    | "reset"
    | "swarm"
    | "synthesize"
    | "reattack"
    | "solidity"
    | "upgrade"
    | "export"
    | "tab-twin"
    | "tab-redteam"
    | "tab-invariants"
    | "tab-firewall"
    | "tab-upgrades"
    | "tab-vault";
  disabled?: boolean;
  onSelect: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  actions: CommandPaletteAction[];
  onClose: () => void;
}

function renderIcon(icon: CommandPaletteAction["icon"]) {
  switch (icon) {
    case "shock":
      return <Zap size={14} />;
    case "reset":
      return <RefreshCw size={14} />;
    case "swarm":
      return <Flame size={14} />;
    case "synthesize":
      return <Sparkles size={14} />;
    case "reattack":
      return <ShieldCheck size={14} />;
    case "solidity":
      return <FileCode2 size={14} />;
    case "upgrade":
      return <GitPullRequest size={14} />;
    case "export":
      return <Download size={14} />;
    case "tab-twin":
      return <Activity size={14} />;
    case "tab-redteam":
      return <Flame size={14} />;
    case "tab-invariants":
      return <Sparkles size={14} />;
    case "tab-firewall":
      return <Shield size={14} />;
    case "tab-upgrades":
      return <GitPullRequest size={14} />;
    case "tab-vault":
      return <FileCode2 size={14} />;
  }
}

export function CommandPalette({ open, actions, onClose }: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter(
      (a) =>
        a.label.toLowerCase().includes(q) ||
        a.description.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q)
    );
  }, [actions, query]);

  useEffect(() => {
    if (open) {
      setQuery("");
      setActiveIndex(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  if (!open) return null;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => (filtered.length > 0 ? (prev + 1) % filtered.length : 0));
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) =>
        filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0
      );
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      const chosen = filtered[activeIndex];
      if (chosen && !chosen.disabled) {
        onClose();
        chosen.onSelect();
      }
    }
  };

  return (
    <div
      className="cmd-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="cmd-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="War-Room Command Palette"
        onKeyDown={handleKeyDown}
      >
        <div className="cmd-header">
          <Search size={15} color="var(--steel)" aria-hidden="true" />
          <input
            ref={inputRef}
            className="cmd-input"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Execute war-room command or jump to tab…"
            aria-label="Search commands"
          />
          <button
            type="button"
            className="cmd-kbd-btn"
            onClick={onClose}
            aria-label="Close command palette"
          >
            ESC
          </button>
        </div>

        <div className="cmd-list" role="listbox" aria-label="Available commands">
          {filtered.length === 0 ? (
            <div className="cmd-empty mono">No matching war-room commands for “{query}”.</div>
          ) : (
            filtered.map((item, idx) => {
              const selected = idx === activeIndex;
              const toneClass = item.tone ? `tone-${item.tone}` : "";
              return (
                <button
                  key={item.id}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  disabled={item.disabled}
                  className={`cmd-item ${selected ? "selected" : ""} ${toneClass}`}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => {
                    if (item.disabled) return;
                    onClose();
                    item.onSelect();
                  }}
                >
                  <span className="cmd-item-icon" aria-hidden="true">
                    {renderIcon(item.icon)}
                  </span>
                  <span className="cmd-item-body">
                    <span className="cmd-item-title">
                      {item.label}
                      <span className="cmd-item-cat">{item.category}</span>
                    </span>
                    <span className="cmd-item-desc">{item.description}</span>
                  </span>
                  {item.shortcut && <kbd className="cmd-kbd">{item.shortcut}</kbd>}
                </button>
              );
            })
          )}
        </div>

        <div className="cmd-footer mono">
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
            <Command size={11} aria-hidden="true" />
            SentinelTwin War-Room Palette
          </span>
          <span>↑↓ Navigate · ↵ Run · 1–6 Tabs · ESC Close</span>
        </div>
      </div>
    </div>
  );
}
