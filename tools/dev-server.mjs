// Локальная проверка без Telegram и Cloudflare: node tools/dev-server.mjs
// Откройте два окна: http://localhost:8787/?dev=101:Тимур и http://localhost:8787/?dev=202:Алина
// (ссылку-приглашение открывайте так: http://localhost:8787/?dev=202:Алина&start=inv_КОД)
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import { makeD1 } from "../test/d1.mjs";
import { handle } from "../src/worker.js";

const PORT = Number(process.env.PORT || 8787);
const root = new URL("../public/", import.meta.url);
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".png": "image/png", ".webp": "image/webp", ".svg": "image/svg+xml" };
const ASSETS = { async fetch(req) {
  let p = new URL(req.url).pathname; if (p.endsWith("/")) p += "index.html";
  try { const body = await readFile(new URL("." + p, root)); return new Response(body, { headers: { "content-type": types[extname(p)] || "application/octet-stream" } }); }
  catch { return new Response("Not found", { status: 404 }); }
} };
const env = { DB: makeD1(), ASSETS, DEV_AUTH: "1", BOT_USERNAME: "lovebet_bot", APP_URL: `http://localhost:${PORT}/` };

createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c);
  const body = chunks.length ? Buffer.concat(chunks) : undefined;
  const r = await handle(new Request(`http://localhost:${PORT}${req.url}`, { method: req.method, headers: req.headers, body: req.method === "GET" ? undefined : body }), env, { waitUntil() {} });
  res.writeHead(r.status, Object.fromEntries(r.headers));
  res.end(Buffer.from(await r.arrayBuffer()));
}).listen(PORT, () => console.log(`Открой http://localhost:${PORT}/?dev=101:Тимур и http://localhost:${PORT}/?dev=202:Алина`));
