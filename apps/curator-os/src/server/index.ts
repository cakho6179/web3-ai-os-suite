import { serve } from "@hono/node-server";
import { createApp } from "./app.js";

const port = process.env.PORT ? Number(process.env.PORT) : 4106;
const hostname = process.env.HOST?.trim() || "127.0.0.1";
const dataDir = process.env.DATA_DIR ?? ".data";
const serveStatic = process.env.SERVE_STATIC === "true";

const app = createApp({
  dataDir,
  serveStatic,
});

const server = serve({
  fetch: app.fetch,
  port,
  hostname,
});

console.log(
  `[CuratorOS API v2.0.0] listening on http://${hostname}:${port} (static=${serveStatic})`
);

function shutdown(signal: string) {
  console.log(`[CuratorOS API] received ${signal}, shutting down gracefully...`);
  server.close(() => {
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 5_000).unref();
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
