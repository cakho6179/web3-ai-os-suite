import { serve } from "@hono/node-server";
import { createApp } from "./app.js";

const port = process.env.PORT ? Number(process.env.PORT) : 4105;
const dataDir = process.env.DATA_DIR ?? ".data";
const app = createApp({ dataDir });

console.log(`[SentinelTwin OS API] listening on http://127.0.0.1:${port}`);
serve({
  fetch: app.fetch,
  port,
});
