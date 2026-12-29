import { spawn, spawnSync } from "node:child_process";
import { appendFileSync, existsSync, readdirSync, statSync } from "node:fs";
import http from "node:http";
import net from "node:net";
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
// Next listens where only this file can reach it, so the preview has one screen.
const inner = "127.0.0.2";
const web = spawn(
  "frontend/node_modules/.bin/next",
  ["dev", "frontend", "-H", inner, "-p", "5174"],
  { stdio: "inherit", env: { ...process.env, NODE_USE_SYSTEM_CA: "1" } },
);
// The preview kept showing old code after a reload. Next names its dev files the
// same across edits, so a copy kept anywhere between here and the browser hides
// the edit. Pages now ask for their files with the time of the newest source
// edit, and nothing sent from here may be kept or revalidated.
const sources = ["frontend/app", "frontend/lib", "frontend/server", "frontend/public", "frontend/next.config.mjs"];
function newest(path) {
  try {
    const stat = statSync(path);
    if (!stat.isDirectory()) return stat.mtimeMs;
    return Math.max(0, ...readdirSync(path).map((name) => newest(`${path}/${name}`)));
  } catch {
    return 0;
  }
}
const trace = (req, note) => process.env.PREVIEW_TRACE && appendFileSync(process.env.PREVIEW_TRACE,
  [new Date().toISOString().slice(11, 19), req.socket.remoteAddress, req.headers["x-forwarded-for"] || "-", note, req.method, req.url.slice(0, 110),
    "inm=" + (req.headers["if-none-match"] || "-"), "cc=" + (req.headers["cache-control"] || "-"), "host=" + req.headers.host,
    "origin=" + (req.headers.origin || "-"), "ua=" + (req.headers["user-agent"] || "").slice(-40)].join(" ") + "\n");
const front = http.createServer((req, res) => {
  res.on("finish", () => trace(req, res.statusCode));
  const page = req.method === "GET" && !req.url.startsWith("/_next/") &&
    ((req.headers.accept || "").includes("text/html") || "rsc" in req.headers);
  const headers = { ...req.headers };
  delete headers["if-none-match"];
  delete headers["if-modified-since"];
  if (page) headers["accept-encoding"] = "identity";
  const upstream = http.request(
    { host: inner, port: 5174, method: req.method, path: req.url, headers },
    (reply) => {
      const next = { ...reply.headers, "cache-control": "no-store" };
      delete next.etag;
      delete next["last-modified"];
      if (!page || reply.headers["content-encoding"]) {
        res.writeHead(reply.statusCode, next);
        reply.pipe(res);
        return;
      }
      const parts = [];
      reply.on("data", (part) => parts.push(part));
      reply.on("end", () => {
        const version = Math.round(Math.max(...sources.map(newest))).toString(36);
        const body = Buffer.concat(parts).toString()
          .replace(/(\/_next\/static\/[^"'\\?\s<>]+\.(?:js|css))(?=["'\\])/g, `$1?v=${version}`);
        delete next["content-length"];
        delete next["transfer-encoding"];
        res.writeHead(reply.statusCode, next);
        res.end(body);
      });
    },
  );
  upstream.on("error", () => {
    if (!res.headersSent) res.writeHead(502, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
    res.end('<!doctype html><html lang="ko"><meta charset="utf-8"><meta http-equiv="refresh" content="2"><p>미리보기를 준비하고 있어요. 곧 열려요.</p></html>');
  });
  req.pipe(upstream);
});
front.on("upgrade", (req, socket, head) => {
  trace(req, "ws");
  const upstream = net.connect(5174, inner, () => {
    const lines = [`${req.method} ${req.url} HTTP/1.1`];
    for (let i = 0; i < req.rawHeaders.length; i += 2) lines.push(`${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}`);
    upstream.write(lines.join("\r\n") + "\r\n\r\n");
    upstream.write(head);
    socket.pipe(upstream).pipe(socket);
  });
  for (const end of [socket, upstream]) end.on("error", () => { socket.destroy(); upstream.destroy(); });
});
front.listen(5173, "0.0.0.0");
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => {
    api.kill();
    web.kill();
  });
web.on("exit", () => {
  api.kill();
  front.close();
  front.closeAllConnections();
});
