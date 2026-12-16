#!/usr/bin/env node
// Serves a folder over HTTP with a single-page-app fallback to index.html.
// Used only by the guide-clips Playwright run, for the phone app's web export.
// Usage: node scripts/guides/serve-static.mjs <dir> <port>
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const [dir, port] = [path.resolve(process.argv[2] ?? "."), Number(process.argv[3] ?? 3430)];
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".ttf": "font/ttf", ".woff2": "font/woff2", ".webp": "image/webp", ".mp4": "video/mp4", ".wasm": "application/wasm" };

http
  .createServer((req, res) => {
    const url = decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname);
    let file = path.join(dir, url);
    if (!file.startsWith(dir)) {
      res.writeHead(403).end();
      return;
    }
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      const html = path.join(dir, `${url.replace(/\/$/, "")}.html`);
      file = fs.existsSync(html) ? html : path.join(dir, "index.html");
    }
    res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" });
    fs.createReadStream(file).pipe(res);
  })
  .listen(port, "127.0.0.1", () => console.log(`serving ${dir} on ${port}`));
