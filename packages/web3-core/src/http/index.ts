import { randomUUID, timingSafeEqual } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import type { Hono } from "hono";
import { cors } from "hono/cors";
import { streamSSE } from "hono/streaming";
import { errResponse } from "@hackathon/core";
import type { LiveEventEnvelope } from "../types.js";

type Listener = (event: LiveEventEnvelope) => void;

export class LiveEventBus {
  private readonly service: string;
  private readonly listeners = new Set<Listener>();
  private readonly history: LiveEventEnvelope[] = [];
  private readonly maxHistory: number;

  constructor(service: string, maxHistory = 60) {
    this.service = service;
    this.maxHistory = maxHistory;
  }

  emit(input: {
    topic: string;
    severity?: LiveEventEnvelope["severity"];
    summary: string;
    payload?: Record<string, unknown>;
  }): LiveEventEnvelope {
    const event: LiveEventEnvelope = {
      id: `evt-${randomUUID().slice(0, 8)}`,
      service: this.service,
      topic: input.topic,
      severity: input.severity ?? "info",
      summary: input.summary,
      timestamp: new Date().toISOString(),
      payload: input.payload,
    };
    this.history.push(event);
    if (this.history.length > this.maxHistory) {
      this.history.splice(0, this.history.length - this.maxHistory);
    }
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch {
        // Isolate subscriber errors
      }
    }
    return event;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  recent(limit = 20): LiveEventEnvelope[] {
    if (limit <= 0) return [];
    return this.history.slice(-limit);
  }
}

function safeKeyEquals(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

interface RateBucket {
  count: number;
  resetAt: number;
}

export interface ProductionMiddlewareOptions {
  serviceName: string;
  version: string;
  enableRateLimit?: boolean;
  rateLimitRpm?: number;
  apiKey?: string;
}

export function applyProductionMiddleware(
  app: Hono,
  opts: ProductionMiddlewareOptions
): void {
  const corsOrigin = process.env.CORS_ORIGIN?.trim() || "*";
  app.use(
    "/api/*",
    cors({
      origin: corsOrigin,
      allowMethods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
      allowHeaders: [
        "Content-Type",
        "Authorization",
        "X-API-Key",
        "X-PAYMENT",
        "X-ESCROW-BINDING",
      ],
      exposeHeaders: [
        "X-Request-Id",
        "X-Response-Time-Ms",
        "X-RateLimit-Remaining",
        "X-PAYMENT-REQUIRED",
        "X-PAYMENT-RESPONSE",
      ],
    })
  );

  const buckets = new Map<string, RateBucket>();

  app.use("*", async (c, next) => {
    const start = performance.now();
    const requestId = c.req.header("x-request-id") || `req-${randomUUID().slice(0, 8)}`;
    c.header("X-Request-Id", requestId);
    c.header("X-Service", opts.serviceName);
    c.header("X-Content-Type-Options", "nosniff");
    c.header("X-Frame-Options", "DENY");
    c.header("Referrer-Policy", "no-referrer");
    c.header("Permissions-Policy", "camera=(), microphone=(), geolocation=()");

    const method = c.req.method.toUpperCase();
    const path = c.req.path;
    const isMutatingApi =
      path.startsWith("/api/") &&
      (method === "POST" || method === "PATCH" || method === "PUT" || method === "DELETE");

    if (isMutatingApi) {
      const configuredKey = opts.apiKey !== undefined ? opts.apiKey.trim() : process.env.API_KEY?.trim() || "";
      if (configuredKey) {
        const authHeader = c.req.header("authorization") || "";
        const bearer = authHeader.toLowerCase().startsWith("bearer ")
          ? authHeader.slice(7).trim()
          : "";
        const headerKey = c.req.header("x-api-key")?.trim() || "";
        const provided = bearer || headerKey;
        if (!provided || !safeKeyEquals(provided, configuredKey)) {
          return c.json(errResponse("Unauthorized: valid API key required for mutating request."), 401);
        }
      }

      if (opts.enableRateLimit !== false) {
        const limitRpm =
          opts.rateLimitRpm ??
          Math.max(10, Number.parseInt(process.env.RATE_LIMIT_RPM || "240", 10) || 240);
        const clientKey =
          c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ||
          c.req.header("x-real-ip")?.trim() ||
          "local";
        const now = Date.now();
        let bucket = buckets.get(clientKey);
        if (!bucket || now >= bucket.resetAt) {
          bucket = { count: 0, resetAt: now + 60_000 };
          buckets.set(clientKey, bucket);
        }
        bucket.count += 1;
        const remaining = Math.max(0, limitRpm - bucket.count);
        c.header("X-RateLimit-Remaining", String(remaining));
        if (bucket.count > limitRpm) {
          return c.json(errResponse(`Rate limit exceeded (${limitRpm} mutating req/min).`), 429);
        }
      }
    }

    await next();
    const elapsedMs = Math.max(0.1, Number((performance.now() - start).toFixed(2)));
    c.header("X-Response-Time-Ms", String(elapsedMs));
  });
}

export function mountSseEndpoint(app: Hono, path: string, bus: LiveEventBus): void {
  app.get(path, (c) => {
    return streamSSE(c, async (stream) => {
      await stream.writeSSE({
        event: "connected",
        data: JSON.stringify({
          timestamp: new Date().toISOString(),
          recent: bus.recent(10),
        }),
      });

      const unsubscribe = bus.subscribe((evt) => {
        void stream.writeSSE({
          event: evt.topic,
          id: evt.id,
          data: JSON.stringify(evt),
        });
      });

      const keepalive = setInterval(() => {
        void stream.write(": keepalive\n\n");
      }, 15_000);

      await new Promise<void>((resolvePromise) => {
        c.req.raw.signal.addEventListener("abort", () => resolvePromise(), { once: true });
      });

      clearInterval(keepalive);
      unsubscribe();
    });
  });
}

export interface OpenApiEndpointSpec {
  path: string;
  method: "get" | "post" | "patch" | "delete";
  summary: string;
  tags?: string[];
  responses?: Record<string, string>;
}

export function buildOpenApiSpec(input: {
  title: string;
  version: string;
  description: string;
  serverUrl: string;
  endpoints: OpenApiEndpointSpec[];
}): Record<string, unknown> {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const ep of input.endpoints) {
    paths[ep.path] = paths[ep.path] ?? {};
    const responses: Record<string, unknown> = {};
    for (const [code, desc] of Object.entries(ep.responses ?? { "200": "OK" })) {
      responses[code] = { description: desc };
    }
    paths[ep.path]![ep.method] = {
      summary: ep.summary,
      tags: ep.tags ?? ["api"],
      responses,
    };
  }
  return {
    openapi: "3.1.0",
    info: {
      title: input.title,
      version: input.version,
      description: input.description,
    },
    servers: [{ url: input.serverUrl }],
    paths,
  };
}

const MIME_MAP: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".ico": "image/x-icon",
};

export function mountStaticFrontend(app: Hono, distDir: string): void {
  const root = resolve(distDir);
  if (!existsSync(root)) return;

  app.get("*", (c, next) => {
    if (c.req.path.startsWith("/api/")) return next();
    const relPath = c.req.path === "/" ? "index.html" : c.req.path.replace(/^\/+/, "");
    const candidate = resolve(join(root, relPath));
    // Prevent directory traversal outside distDir.
    if (!candidate.startsWith(root)) {
      return c.text("Forbidden", 403);
    }
    const target = existsSync(candidate) && extname(candidate) ? candidate : join(root, "index.html");
    if (!existsSync(target)) return next();
    const ext = extname(target).toLowerCase();
    const body = readFileSync(target);
    return c.body(body, 200, {
      "Content-Type": MIME_MAP[ext] ?? "application/octet-stream",
      "Cache-Control": ext === ".html" ? "no-cache" : "public, max-age=3600",
    });
  });
}
