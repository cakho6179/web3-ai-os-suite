import { serve } from "@hono/node-server";
import { createForgeApp } from "./app.js";

const port = process.env.PORT ? Number(process.env.PORT) : 4102;
const app = createForgeApp(".data/forge-os.json");

console.log(`[forge-os] API server listening on http://127.0.0.1:${port}`);

serve({
  fetch: app.fetch,
  port,
});
