import { coach } from "../frontend/server/coach";
import { places } from "../frontend/server/places";
import { streetlights, type Lamp } from "../frontend/server/streetlights";
type DB = {
  prepare(sql: string): {
    bind(keys: string): { all(): Promise<{ results: Lamp[] }> };
  };
};
export default {
  fetch(
    req: Request,
    env: Parameters<typeof coach>[1] & Parameters<typeof places>[1] & { DB: DB },
  ) {
    if (new URL(req.url).pathname === "/streetlights")
      return streetlights(
        req,
        async (sql, keys) =>
          (await env.DB.prepare(sql).bind(keys).all()).results,
      );
    if (new URL(req.url).pathname === "/places") return places(req, env);
    if (new URL(req.url).pathname === "/coach") return coach(req, env);
    return new Response("Not found", { status: 404 });
  },
};
