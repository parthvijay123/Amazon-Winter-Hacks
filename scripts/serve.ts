import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { createHandler, handler } from "../src/api/handler.js";
import { ensureTable } from "../src/store/dynamo.js";
import { MemoryStore } from "../src/store/memory.js";

const preview = process.argv.includes("--preview");
const dispatch = preview ? createHandler(new MemoryStore()) : handler;
const sam = process.argv.includes("--sam");
const mode = preview ? "In-memory preview" : sam ? "AWS SAM + DynamoDB Local" : "Node + DynamoDB Local";
const assets = new Map<string, readonly [string, string]>([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/app.js", ["app.js", "text/javascript"]],
  ["/app.css", ["app.css", "text/css"]],
] as const);

if (!preview) await ensureTable();
const server = createServer(async (req, res) => {
  try {
    const path = (req.url ?? "/").split("?")[0]!;
    const asset = assets.get(path);
    if (asset) {
      const contents = await readFile("dist/public/" + asset[0]);
      res.writeHead(200, { "Content-Type": asset[1], "Cache-Control": "no-store" });
      if (path === "/")
        return res.end(
          contents.toString().replace('<html lang="en"', `<html lang="en" data-mode="${mode}"`),
        );
      return res.end(contents);
    }
    if (!path.startsWith("/api/")) return res.writeHead(404).end();
    const method = req.method ?? "GET";
    if (method === "POST" && !req.headers["content-type"]?.startsWith("application/json")) {
      return res.writeHead(415).end();
    }
    let body = "";
    req.setEncoding("utf8");
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 2048) return res.writeHead(413).end();
    }
    if (sam) {
      const upstream = await fetch("http://127.0.0.1:3000" + path, {
        method,
        headers: { "Content-Type": "application/json" },
        ...(body ? { body } : {}),
        // SAM may need to pull its runtime image before the first shift can open.
        signal: AbortSignal.timeout(path.endsWith("/commands") ? 25_000 : 120_000),
      });
      res.writeHead(upstream.status, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      });
      return res.end(await upstream.text());
    }
    const result = await dispatch({ rawPath: path, requestContext: { http: { method } }, body });
    res.writeHead(result.statusCode, result.headers);
    return res.end(result.body);
  } catch (error) {
    console.error(error);
    if (!res.headersSent) res.writeHead(503);
    res.end();
  }
});

const port = preview ? 4173 : 5173;
server.listen(port, "127.0.0.1", () => {
  console.log(`http://127.0.0.1:${port} • ${mode}`);
});
