// Builds the web version of the app pointed at the E2E backend and serves it.
// Used by playwright.config.ts; no extra dependencies.
//
//   node e2e/web-server.mjs <port> <backendUrl>
//   SKIP_WEB_BUILD=1 reuses the previous build.
import { spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { existsSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { dirname, extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(projectRoot, "e2e", ".web-build");
const port = Number(process.argv[2] ?? 8095);
const backendUrl = process.argv[3] ?? "http://127.0.0.1:3101";

if (!process.env.SKIP_WEB_BUILD || !existsSync(join(outDir, "index.html"))) {
  console.log(`Building web app against ${backendUrl} ...`);
  const result = spawnSync(
    "npx",
    ["expo", "export", "--platform", "web", "--output-dir", outDir, "--clear"],
    {
      cwd: projectRoot,
      stdio: "inherit",
      shell: process.platform === "win32",
      env: { ...process.env, EXPO_OFFLINE: "1", EXPO_PUBLIC_SOCKET_SERVER_URL: backendUrl },
    },
  );
  if (result.status !== 0) process.exit(result.status ?? 1);
}

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
  ".svg": "image/svg+xml",
  ".ttf": "font/ttf",
};

async function resolveFile(urlPath) {
  const candidate = join(outDir, normalize(decodeURIComponent(urlPath)));
  if (!candidate.startsWith(outDir)) return null;
  try {
    if ((await stat(candidate)).isFile()) return candidate;
  } catch {
    // unknown path: single-page app fallback below
  }
  return join(outDir, "index.html");
}

createServer(async (req, res) => {
  try {
    const file = await resolveFile(new URL(req.url ?? "/", "http://x").pathname);
    if (!file) return void res.writeHead(403).end();
    const body = await readFile(file);
    res.writeHead(200, { "Content-Type": TYPES[extname(file)] ?? "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404).end("Not found");
  }
}).listen(port, "127.0.0.1", () => {
  console.log(`Web app on http://127.0.0.1:${port}`);
});
