/**
 * Immersive India — Local Backend Server (Express-free Node HTTP)
 * Serves the interactive Three.js viewer, local Three.js modules,
 * source photographs from Photo/, generated GLB from output/,
 * and exposes /api/photos, /api/status, and POST /api/reconstruct.
 */
const http = require("http");
const fs = require("fs");
const path = require("path");
const { execFile } = require("child_process");
const { InventoryManager, COUNTER_TOP_Y } = require("./server/inventory");
const { ShopkeeperAI } = require("./server/shopkeeperAI");

const inventory = new InventoryManager();
const shopkeeperAI = new ShopkeeperAI(inventory);

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (chunk) => {
      data += chunk;
      if (data.length > 1e6) req.destroy();
    });
    req.on("end", () => {
      try {
        resolve(data ? JSON.parse(data) : {});
      } catch (e) {
        reject(e);
      }
    });
    req.on("error", reject);
  });
}

const PORT = Number(process.env.PORT) || 3000;
const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, "public");
const PHOTO_DIR = path.join(ROOT, "Photo");
const OUTPUT_DIR = path.join(ROOT, "output");
const THREE_DIR = path.join(ROOT, "node_modules", "three");
const GLB_PATH = path.join(OUTPUT_DIR, "shree_ganesh_kirana_store.glb");
const REPORT_PATH = path.join(OUTPUT_DIR, "reconstruction_report.json");
const RECONSTRUCT_SCRIPT = path.join(ROOT, "reconstruct", "reconstruct.py");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".glb": "model/gltf-binary",
  ".gltf": "model/gltf+json",
};

let isReconstructing = false;

function sendJson(res, code, data) {
  const body = JSON.stringify(data);
  res.writeHead(code, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(body);
}

function safeJoin(base, rel) {
  const decoded = decodeURIComponent(rel.split("?")[0]);
  const target = path.normalize(path.join(base, decoded));
  if (!target.startsWith(base)) return null;
  return target;
}

function serveFile(res, filePath, noCache = false) {
  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not Found");
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    const headers = {
      "Content-Type": MIME[ext] || "application/octet-stream",
      "Content-Length": stat.size,
      "Cache-Control": noCache || ext === ".glb" ? "no-store" : "public, max-age=3600",
    };
    res.writeHead(200, headers);
    fs.createReadStream(filePath).pipe(res);
  });
}

function getStatusPayload() {
  const exists = fs.existsSync(GLB_PATH);
  let glbStat = null;
  let report = null;
  if (exists) {
    const s = fs.statSync(GLB_PATH);
    glbStat = { size: s.size, mtime: s.mtime.toISOString(), mtimeMs: Math.floor(s.mtimeMs) };
  }
  if (fs.existsSync(REPORT_PATH)) {
    try {
      report = JSON.parse(fs.readFileSync(REPORT_PATH, "utf-8"));
    } catch (_) {
      report = null;
    }
  }
  return {
    ready: exists,
    reconstructing: isReconstructing,
    glbUrl: exists ? `/output/shree_ganesh_kirana_store.glb?v=${glbStat.mtimeMs}` : null,
    glb: glbStat,
    report,
  };
}

const server = http.createServer((req, res) => {
  const urlPath = (req.url || "/").split("?")[0];

  if (req.method === "GET" && urlPath === "/api/status") {
    return sendJson(res, 200, getStatusPayload());
  }

  if (req.method === "GET" && urlPath === "/api/inventory") {
    return sendJson(res, 200, { counterTopY: COUNTER_TOP_Y, items: inventory.getAll() });
  }

  if (req.method === "POST" && urlPath === "/api/inventory/reset") {
    inventory.reset();
    shopkeeperAI.resetContext();
    return sendJson(res, 200, { ok: true, items: inventory.getAll() });
  }

  if (req.method === "POST" && urlPath === "/api/inventory/deduct") {
    readJsonBody(req)
      .then((body) => {
        const result = inventory.deductStock(body.productId, Number(body.quantity) || 1);
        if (!result.ok) return sendJson(res, 400, result);
        return sendJson(res, 200, { ...result, items: inventory.getAll() });
      })
      .catch((err) => sendJson(res, 400, { ok: false, error: String(err) }));
    return;
  }

  if (req.method === "POST" && urlPath === "/api/chat") {
    readJsonBody(req)
      .then((body) => {
        const result = shopkeeperAI.handleMessage(body.message || "");
        if (result.action === "retrieve") {
          const item = inventory.getById(result.productId);
          result.product = item;
          result.dropPositions = [];
          for (let i = 0; i < result.quantity; i++) {
            result.dropPositions.push(inventory.getNextCounterDrop());
          }
        }
        return sendJson(res, 200, { ...result, items: inventory.getAll() });
      })
      .catch((err) => sendJson(res, 400, { error: "Invalid request", details: String(err) }));
    return;
  }

  if (req.method === "GET" && urlPath === "/api/photos") {
    try {
      const files = fs
        .readdirSync(PHOTO_DIR)
        .filter((f) => /\.(png|jpe?g|webp)$/i.test(f))
        .sort()
        .map((f) => {
          const s = fs.statSync(path.join(PHOTO_DIR, f));
          return {
            filename: f,
            url: `/photos/${encodeURIComponent(f)}`,
            size: s.size,
          };
        });
      return sendJson(res, 200, { folder: "Photo/", count: files.length, photos: files });
    } catch (err) {
      return sendJson(res, 500, { error: "Failed to read Photo folder", details: String(err) });
    }
  }

  if (req.method === "POST" && urlPath === "/api/reconstruct") {
    if (isReconstructing) {
      return sendJson(res, 409, { error: "Reconstruction already in progress" });
    }
    isReconstructing = true;
    execFile("python", [RECONSTRUCT_SCRIPT], { cwd: ROOT, timeout: 120000 }, (err, stdout, stderr) => {
      isReconstructing = false;
      if (err) {
        return sendJson(res, 500, {
          error: "Reconstruction failed",
          details: stderr || err.message,
        });
      }
      const payload = getStatusPayload();
      payload.log = (stdout || "").trim();
      return sendJson(res, 200, payload);
    });
    return;
  }

  if (urlPath.startsWith("/three/")) {
    const target = safeJoin(THREE_DIR, urlPath.slice("/three/".length));
    if (!target) {
      res.writeHead(403);
      return res.end("Forbidden");
    }
    return serveFile(res, target);
  }

  if (urlPath.startsWith("/photos/")) {
    const target = safeJoin(PHOTO_DIR, urlPath.slice("/photos/".length));
    if (!target) {
      res.writeHead(403);
      return res.end("Forbidden");
    }
    return serveFile(res, target);
  }

  if (urlPath.startsWith("/output/")) {
    const target = safeJoin(OUTPUT_DIR, urlPath.slice("/output/".length));
    if (!target) {
      res.writeHead(403);
      return res.end("Forbidden");
    }
    return serveFile(res, target, true);
  }

  const rel = urlPath === "/" ? "index.html" : urlPath.slice(1);
  const target = safeJoin(PUBLIC_DIR, rel);
  if (!target) {
    res.writeHead(403);
    return res.end("Forbidden");
  }
  serveFile(res, target, true);
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`[Immersive India] Server running at http://localhost:${PORT}`);
  console.log(`[Immersive India] Source photos: ${PHOTO_DIR}`);
  console.log(`[Immersive India] Output GLB:    ${GLB_PATH}`);
});
