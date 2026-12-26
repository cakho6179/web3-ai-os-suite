import { describe, it, expect } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  AuditChain,
  JsonStore,
  AiAdapter,
  okResponse,
  errResponse,
} from "../src/index.js";

describe("@hackathon/core", () => {
  it("builds and verifies SHA-256 hash-chained audit logs", () => {
    const chain = new AuditChain("crew-os");
    chain.append({
      actor: "agent-01",
      action: "db.read",
      target: "customers",
      outcome: "allowed",
      summary: "Read active customer metadata",
    });
    chain.append({
      actor: "agent-01",
      action: "http.post",
      target: "external-endpoint",
      severity: "critical",
      outcome: "blocked",
      summary: "Blocked exfiltration attempt",
      metadata: { b: 2, a: 1 },
    });

    const result = chain.verifyIntegrity();
    expect(result.valid).toBe(true);
    expect(result.count).toBe(2);

    const bundle = chain.exportBundle();
    expect(bundle.system).toBe("crew-os");
    expect(bundle.verification.valid).toBe(true);
    expect(bundle.entries[1]?.prevHash).toBe(bundle.entries[0]?.hash);
  });

  it("detects tampering inside an audit chain", () => {
    const chain = new AuditChain("forge-os");
    chain.append({
      actor: "eng-lead",
      action: "eco.approve",
      target: "ECO-101",
      outcome: "approved",
      summary: "Approved alternate IGBT supplier",
    });
    chain.append({
      actor: "broker",
      action: "cbam.export",
      target: "SHIP-2026-01",
      outcome: "recorded",
      summary: "Exported broker-ready pack",
    });

    const tampered = chain.getRawEntries();
    tampered[0]!.summary = "Tampered approval record";
    const check = AuditChain.verify(tampered);
    expect(check.valid).toBe(false);
    expect(check.brokenAtIndex).toBe(0);
  });

  it("persists state atomically on disk and isolates mutations", () => {
    const dir = mkdtempSync(join(tmpdir(), "core-store-"));
    const filePath = join(dir, "state.json");
    try {
      const store = new JsonStore(filePath, { count: 1, items: ["a"] });
      const snapshot = store.getState();
      snapshot.items.push("mutated-outside");
      expect(store.getState().items).toEqual(["a"]);

      const next = store.update((draft) => {
        draft.count += 4;
        draft.items.push("b");
        return draft.count;
      });
      expect(next).toBe(5);

      const reloaded = new JsonStore(filePath, { count: 0, items: [] as string[] });
      expect(reloaded.getState()).toEqual({ count: 5, items: ["a", "b"] });

      reloaded.reset({ count: 0, items: [] });
      expect(reloaded.getState().count).toBe(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("supports :memory: mode without touching disk", () => {
    const store = new JsonStore(":memory:", { ok: true, values: [1] });
    store.update((d) => d.values.push(2));
    expect(store.getState().values).toEqual([1, 2]);
  });

  it("runs AiAdapter deterministic fallback when API keys are absent", async () => {
    const prevGemini = process.env.GEMINI_API_KEY;
    const prevOpenai = process.env.OPENAI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    delete process.env.OPENAI_API_KEY;

    try {
      const ai = new AiAdapter();
      expect(ai.getMode()).toBe("deterministic-fallback");
      const res = await ai.analyzeStructured({
        systemPrompt: "sys",
        userPrompt: "usr",
        fallback: () => ({ score: 91, verdict: "pass" }),
      });
      expect(res.mode).toBe("deterministic-fallback");
      expect(res.provider).toBe("local-engine");
      expect(res.output).toEqual({ score: 91, verdict: "pass" });
    } finally {
      if (prevGemini) process.env.GEMINI_API_KEY = prevGemini;
      if (prevOpenai) process.env.OPENAI_API_KEY = prevOpenai;
    }
  });

  it("wraps API responses consistently", () => {
    const ok = okResponse({ hello: "world" });
    expect(ok.ok).toBe(true);
    expect(ok.data).toEqual({ hello: "world" });

    const err = errResponse("bad request");
    expect(err.ok).toBe(false);
    expect(err.error).toBe("bad request");
  });

  it("keeps AuditChain integrity across JSON disk round-trip with undefined/Date metadata", () => {
    const dir = mkdtempSync(join(tmpdir(), "core-audit-"));
    const filePath = join(dir, "audit.json");
    try {
      const chain = new AuditChain("crew-os");
      chain.append({
        actor: "rollback",
        action: "session.rollback",
        target: "ses-1",
        outcome: "rolled_back",
        summary: "Restored record with newly added key",
        metadata: {
          before: undefined,
          when: new Date("2026-12-26T00:00:00.000Z"),
          ratio: Number.NaN,
        },
      });
      const store = new JsonStore(filePath, { entries: chain.getRawEntries() });
      const reloaded = new JsonStore(filePath, { entries: [] });
      const check = AuditChain.verify(reloaded.getState().entries);
      expect(check.valid).toBe(true);
      expect(store.getState().entries.length).toBe(1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("returns empty array for AuditChain.list(0) and negative limits", () => {
    const chain = new AuditChain("intent-os");
    chain.append({
      actor: "gate",
      action: "pr.verify",
      target: "PR-1",
      outcome: "allowed",
      summary: "Verified cleanly",
    });
    expect(chain.list(0)).toEqual([]);
    expect(chain.list(-5)).toEqual([]);
    expect(chain.list(1)).toHaveLength(1);
  });

  it("throws a contextual error when loading a corrupted JsonStore file", async () => {
    const { writeFileSync } = await import("node:fs");
    const dir = mkdtempSync(join(tmpdir(), "core-corrupt-"));
    const filePath = join(dir, "broken.json");
    try {
      writeFileSync(filePath, "{ not valid json", "utf-8");
      expect(() => new JsonStore(filePath, { ok: true })).toThrow(/Corrupted JsonStore file/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
