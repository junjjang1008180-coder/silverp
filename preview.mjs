import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
const seed = spawnSync(
  "wrangler",
  ["d1", "execute", "DB", "--local", "--file", "schema.sql"],
  { stdio: ["ignore", "ignore", "inherit"] },
);
if (seed.status !== 0) console.error("보안등 자료 준비 실패");
if (!existsSync("frontend/node_modules/.bin/next")) {
  const install = spawnSync("npm", ["ci", "--prefix", "frontend"], {
    stdio: "inherit",
  });
  if (install.status !== 0) process.exit(1);
}
const api = spawn(
  "uv",
  [
    "run",
    "--no-project",
    "--with-requirements",
    "backend/requirements.txt",
    "uvicorn",
    "app.main:app",
    "--app-dir",
    "backend",
    "--host",
    "0.0.0.0",
    "--port",
    "8787",
    "--no-access-log",
  ],
  { stdio: "inherit" },
);
const web = spawn(
  "frontend/node_modules/.bin/next",
  ["dev", "frontend", "-H", "0.0.0.0", "-p", "5173"],
  { stdio: "inherit", env: { ...process.env, NODE_USE_SYSTEM_CA: "1" } },
);
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => {
    api.kill();
    web.kill();
  });
web.on("exit", () => api.kill());
