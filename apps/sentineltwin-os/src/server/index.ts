import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import { mountStaticFrontend } from "@hackathon/web3-core/http";
import { createApp } from "./app.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const port = process.env.PORT ? Number(process.env.PORT) : 4105;
const hostname = process.env.HOST?.trim() || "127.0.0.1";
const dataDir = process.env.DATA_DIR ?? ".data";
const serveStatic = process.env.SERVE_STATIC === "true";

const app = createApp({ dataDir });

if (serveStatic) {
  const distDir = resolve(__dirname, "../../dist");
  mountStaticFrontend(app, distDir);
  console.log(`[SentinelTwin OS] serving static frontend from ${distDir}`);
}

console.log(`[SentinelTwin OS API v2.0.0] listening on http://${hostname}:${port}`);
const server = serve({
  fetch: app.fetch,
  port,
  hostname,
});

function shutdown(signal: string) {
  console.log(`[SentinelTwin OS API] received ${signal}, shutting down gracefully...`);
  server.close(() => {
    console.log("[SentinelTwin OS API] server closed cleanly.");
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 5000).unref();
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
