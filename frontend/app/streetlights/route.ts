import { readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { streetlights, type Lamp } from "../../server/streetlights";

export const runtime = "nodejs";
export async function POST(request: Request) {
  const root = existsSync(join(process.cwd(), "wrangler.jsonc"))
    ? process.cwd()
    : join(process.cwd(), "..");
  const dir = join(root, ".wrangler/state/v3/d1/miniflare-D1DatabaseObject");
  return streetlights(request, async (sql, keys) => {
    const { DatabaseSync } = process.getBuiltinModule(
      "node:sqlite",
    ) as typeof import("node:sqlite");
    for (const name of readdirSync(dir).filter(
      (s) => s.endsWith(".sqlite") && s !== "metadata.sqlite",
    )) {
      const db = new DatabaseSync(join(dir, name), { readOnly: true });
      try {
        if (
          db
            .prepare(
              "SELECT 1 FROM sqlite_master WHERE type='table' AND name='streetlights'",
            )
            .get()
        )
          return db.prepare(sql).all(keys) as Lamp[];
      } finally {
        db.close();
      }
    }
    throw Error("보안등 자료 준비 필요");
  });
}
