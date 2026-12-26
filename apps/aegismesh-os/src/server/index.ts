import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import { mountStaticFrontend } from "@hackathon/web3-core/http";
import { createApp } from "./app.js";

const port = process.env.PORT ? Number(process.env.PORT) : 4104;
const hostname = process.env.HOST?.trim() || "127.0.0.1";
const app = createApp();

if (process.env.SERVE_STATIC === "true") {
  const __dirname = dirname(fileURLToPath(import.meta.url));
  const distDir = resolve(__dirname, "../../dist");
  mountStaticFrontend(app, distDir);
  console.log(`[AegisMesh OS] serving static frontend from ${distDir}`);
}

const server = serve(
  {
    fetch: app.fetch,
    port,
    hostname,
  },
  (info) => {
    console.log(`[AegisMesh OS API v2.0.0] listening on http://${info.address}:${info.port}`);
  }
);

function shutdown(signal: string) {
  console.log(`[AegisMesh OS API] received ${signal}, shutting down gracefully...`);
  server.close(() => {
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 5000).unref();
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
