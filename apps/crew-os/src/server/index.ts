import { serve } from "@hono/node-server";
import { createCrewApp } from "./app.js";

const port = process.env.PORT ? Number(process.env.PORT) : 4101;
const storePath = process.env.CREW_STORE_PATH || ".data/crew-os.json";
const app = createCrewApp(storePath);

serve(
  {
    fetch: app.fetch,
    port,
  },
  (info) => {
    console.log(`[crew-os] API server listening on http://127.0.0.1:${info.port}`);
  }
);
