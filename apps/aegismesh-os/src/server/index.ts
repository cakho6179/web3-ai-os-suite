import { serve } from "@hono/node-server";
import { createApp } from "./app.js";

const port = process.env.PORT ? Number(process.env.PORT) : 4104;
const app = createApp();

console.log(`[AegisMesh OS API] listening on http://127.0.0.1:${port}`);
serve({
  fetch: app.fetch,
  port,
});
