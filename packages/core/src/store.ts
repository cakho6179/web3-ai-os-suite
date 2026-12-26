import { mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { randomUUID } from "node:crypto";

export class JsonStore<T> {
  private state: T;
  private readonly filePath: string;
  private readonly inMemory: boolean;

  constructor(filePath: string, initialState: T) {
    this.filePath = filePath;
    this.inMemory = filePath === ":memory:";

    if (!this.inMemory && existsSync(this.filePath)) {
      const raw = readFileSync(this.filePath, "utf-8");
      try {
        this.state = JSON.parse(raw) as T;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        throw new Error(`Corrupted JsonStore file at "${this.filePath}": ${msg}`);
      }
    } else {
      this.state = structuredClone(initialState);
      if (!this.inMemory) {
        this.persist();
      }
    }
  }

  getState(): T {
    return structuredClone(this.state);
  }

  update<R = void>(mutator: (draft: T) => R): R {
    const draft = structuredClone(this.state);
    const result = mutator(draft);
    this.state = draft;
    if (!this.inMemory) {
      this.persist();
    }
    return result;
  }

  reset(nextState: T): void {
    this.state = structuredClone(nextState);
    if (!this.inMemory) {
      this.persist();
    }
  }

  private persist(): void {
    const dir = dirname(this.filePath);
    mkdirSync(dir, { recursive: true });
    const tmpPath = join(dir, `.tmp-${process.pid}-${randomUUID()}.json`);
    try {
      writeFileSync(tmpPath, JSON.stringify(this.state, null, 2), "utf-8");
      renameSync(tmpPath, this.filePath);
    } catch (err) {
      try {
        if (existsSync(tmpPath)) {
          unlinkSync(tmpPath);
        }
      } catch {
        // Ignore cleanup failure to preserve original write error.
      }
      throw err;
    }
  }
}
