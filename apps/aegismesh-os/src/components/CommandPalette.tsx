import { useEffect, useMemo, useRef, useState } from "react";
import { Command, CornerDownLeft, Search, X } from "lucide-react";

export interface CommandAction {
  id: string;
  group: "Flagship Actions" | "Navigate Workspaces" | "Ledger & Security";
  label: string;
  description: string;
  shortcut?: string;
  tone?: "cyan" | "emerald" | "amber" | "crimson";
  disabled?: boolean;
  onSelect: () => void | Promise<void>;
}

interface CommandPaletteProps {
  open: boolean;
  actions: CommandAction[];
  onClose: () => void;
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
        a.group.toLowerCase().includes(q)
    );
  }, [actions, query]);

  useEffect(() => {
    if (open) {
      setQuery("");
      setActiveIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [open]);

  useEffect(() => {
    if (activeIndex >= filtered.length) {
      setActiveIndex(Math.max(0, filtered.length - 1));
    }
  }, [activeIndex, filtered.length]);

  if (!open) return null;

  const grouped = new Map<string, Array<{ action: CommandAction; flatIndex: number }>>();
  filtered.forEach((action, flatIndex) => {
    const list = grouped.get(action.group) ?? [];
    list.push({ action, flatIndex });
    grouped.set(action.group, list);
  });

  const handleSelect = (action: CommandAction) => {
    if (action.disabled) return;
    onClose();
    void action.onSelect();
  };

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="cmd-palette"
        role="dialog"
        aria-modal="true"
        aria-label="AegisMesh Tactical Command Palette"
      >
        <div className="cmd-search-row">
          <Search size={15} className="cmd-search-icon" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            className="cmd-input"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActiveIndex((prev) =>
                  filtered.length === 0 ? 0 : (prev + 1) % filtered.length
                );
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActiveIndex((prev) =>
                  filtered.length === 0 ? 0 : (prev - 1 + filtered.length) % filtered.length
                );
              } else if (e.key === "Enter" && filtered[activeIndex]) {
                e.preventDefault();
                handleSelect(filtered[activeIndex]);
              } else if (e.key === "Escape") {
                e.preventDefault();
                onClose();
              }
            }}
            placeholder="Run flagship demo, switch workspace, verify ledger…"
            aria-label="Filter commands"
            aria-autocomplete="list"
            aria-controls="aegis-cmd-list"
          />
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close command palette"
          >
            <X size={14} />
          </button>
        </div>

        <div id="aegis-cmd-list" className="cmd-list" role="listbox" aria-label="Available commands">
          {filtered.length === 0 ? (
            <div className="cmd-empty mono muted">No matching commands for “{query}”.</div>
          ) : (
            Array.from(grouped.entries()).map(([group, items]) => (
              <div key={group} className="cmd-group">
                <div className="cmd-group-label">{group}</div>
                {items.map(({ action, flatIndex }) => {
                  const isActive = flatIndex === activeIndex;
                  return (
                    <button
                      key={action.id}
                      type="button"
                      role="option"
                      aria-selected={isActive}
                      disabled={action.disabled}
                      className={`cmd-item ${isActive ? "active" : ""} ${
                        action.tone ? `tone-${action.tone}` : ""
                      }`}
                      onMouseEnter={() => setActiveIndex(flatIndex)}
                      onClick={() => handleSelect(action)}
                    >
                      <div className="cmd-item-main">
                        <span className="cmd-item-label">{action.label}</span>
                        <span className="cmd-item-desc">{action.description}</span>
                      </div>
                      <div className="cmd-item-meta">
                        {action.shortcut && <kbd className="kbd">{action.shortcut}</kbd>}
                        {isActive && <CornerDownLeft size={12} aria-hidden="true" />}
                      </div>
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        <div className="cmd-footer">
          <span className="cmd-footer-hint">
            <Command size={11} aria-hidden="true" /> AegisMesh Tactical Palette
          </span>
          <div className="row" style={{ gap: 10 }}>
            <span>
              <kbd className="kbd">↑↓</kbd> navigate
            </span>
            <span>
              <kbd className="kbd">↵</kbd> execute
            </span>
            <span>
              <kbd className="kbd">esc</kbd> close
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
