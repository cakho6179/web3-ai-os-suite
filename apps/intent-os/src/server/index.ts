import { serve } from "@hono/node-server";
import { createIntentApp } from "./app.js";

const port = process.env.PORT ? Number(process.env.PORT) : 4103;
const app = createIntentApp();

console.log(`[IntentOS API] listening on http://127.0.0.1:${port}`);
serve({
  fetch: app.fetch,
  port,
});
