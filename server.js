"use strict";

const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const ROOT = __dirname;
const PORT = Number(process.env.PORT) || 8080;
const HOST = process.env.HOST || "0.0.0.0";
const MAX_BODY_BYTES = 16 * 1024; // 16 KB request limit

// Load local .env file if present (never log or expose values)
(function loadDotEnv() {
  const envPath = path.join(ROOT, ".env");
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
})();

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".webp": "image/webp",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".mp4": "video/mp4",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".ico": "image/x-icon"
};

// Simple in-memory per-IP rate limiter (max 5 enquiry requests per 10 minutes)
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX = 5;
const rateStore = new Map();

function isRateLimited(ip) {
  const now = Date.now();
  const entry = rateStore.get(ip);
  if (!entry || now - entry.start > RATE_WINDOW_MS) {
    rateStore.set(ip, { start: now, count: 1 });
    return false;
  }
  entry.count += 1;
  return entry.count > RATE_MAX;
}

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store"
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(Object.assign(new Error("Payload too large"), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(Object.assign(new Error("Invalid JSON body"), { status: 400 }));
      }
    });
    req.on("error", (err) => reject(err));
  });
}

async function handleEnquiry(req, res) {
  const clientIp = (req.headers["x-forwarded-for"] || req.socket.remoteAddress || "unknown")
    .split(",")[0]
    .trim();

  if (isRateLimited(clientIp)) {
    return sendJson(res, 429, {
      success: false,
      error: "Too many enquiry requests. Please wait a few minutes and try again."
    });
  }

  let body;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    return sendJson(res, err.status || 400, { success: false, error: err.message });
  }

  // Honeypot bot check
  if (body.company_website && String(body.company_website).trim() !== "") {
    return sendJson(res, 400, { success: false, error: "Invalid submission." });
  }

  const name = String(body.name || "").trim();
  const mobileRaw = String(body.mobile || body.phone || "").trim();
  const location = String(body.location || "").trim();
  const purpose = String(body.purpose || body.service || "").trim();
  const details = String(body.details || body.message || "").trim();

  const digits = mobileRaw.replace(/\D/g, "");
  const isValidMobile = /^(91)?[6-9]\d{9}$/.test(digits);
  if (name.length < 2 || name.length > 120) {
    return sendJson(res, 400, { success: false, error: "Please enter a valid full name." });
  }
  if (!isValidMobile) {
    return sendJson(res, 400, { success: false, error: "Please enter a valid 10-digit Indian mobile number." });
  }
  if (location.length < 2 || location.length > 160) {
    return sendJson(res, 400, { success: false, error: "Please enter a valid project location." });
  }
  if (!purpose || purpose.length > 120) {
    return sendJson(res, 400, { success: false, error: "Please select a purpose of work." });
  }

  const normalizedMobile = digits.length === 10 ? `+91${digits}` : `+${digits}`;

  const appsScriptUrl = (process.env.APPS_SCRIPT_URL || "").trim();
  const backendSecret = (process.env.BACKEND_SECRET || "").trim();
  const isPlaceholder =
    !appsScriptUrl ||
    !backendSecret ||
    appsScriptUrl.includes("YOUR_DEPLOYMENT_ID") ||
    backendSecret.includes("replace-with-your-backend-secret");

  if (isPlaceholder) {
    console.error("[/api/enquiry] Server configuration missing or still using placeholder values.");
    return sendJson(res, 503, {
      success: false,
      error: "We are temporarily unable to accept online enquiries. Please call 092903 38786 or try again shortly."
    });
  }

  const payload = {
    secret: backendSecret,
    name,
    mobile: normalizedMobile,
    location,
    purpose,
    details: details.slice(0, 1500)
  };

  try {
    const upstream = await fetch(appsScriptUrl, {
      method: "POST",
      redirect: "follow",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });

    const text = await upstream.text();
    let parsed = null;
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }

    if (!parsed || parsed.success !== true) {
      console.error(`[/api/enquiry] Upstream rejected or returned invalid response (status=${upstream.status}).`);
      return sendJson(res, 502, {
        success: false,
        error: "We could not complete your enquiry right now. Please try again or call 092903 38786."
      });
    }

    return sendJson(res, 200, {
      success: true,
      enquiryId: parsed.enquiryId || null,
      submittedAtIst: parsed.submittedAtIst || null,
      emailSent: Boolean(parsed.emailSent),
      pushSent: Boolean(parsed.pushSent)
    });
  } catch (err) {
    console.error("[/api/enquiry] Upstream fetch failed:", err && err.message ? err.message : "unknown error");
    return sendJson(res, 502, {
      success: false,
      error: "We could not connect to our enquiry service right now. Please try again or call 092903 38786."
    });
  }
}

const AUTHORIZED_ADMIN_EMAIL = "starexteriorworks@gmail.com";
const GOOGLE_CERTS_URL = "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";
let cachedCerts = null;
let certsExpiresAt = 0;

async function getGooglePublicCerts() {
  if (cachedCerts && Date.now() < certsExpiresAt) {
    return cachedCerts;
  }
  const res = await fetch(GOOGLE_CERTS_URL);
  if (!res.ok) throw new Error("Failed to fetch Google public certificates");
  const cc = res.headers.get("cache-control") || "";
  const match = /max-age=(\d+)/i.exec(cc);
  const maxAgeSec = match ? Number(match[1]) : 3600;
  cachedCerts = await res.json();
  certsExpiresAt = Date.now() + maxAgeSec * 1000;
  return cachedCerts;
}

function base64UrlDecode(str) {
  const pad = "=".repeat((4 - (str.length % 4)) % 4);
  return Buffer.from(str.replace(/-/g, "+").replace(/_/g, "/") + pad, "base64");
}

async function verifyFirebaseAdminToken(req) {
  const authHeader = req.headers.authorization || "";
  const m = /^Bearer\s+(.+)$/i.exec(authHeader);
  if (!m) return { ok: false, status: 401, error: "Missing Authorization Bearer token." };

  const token = m[1].trim();
  const parts = token.split(".");
  if (parts.length !== 3) return { ok: false, status: 401, error: "Malformed ID token." };

  let header, payload;
  try {
    header = JSON.parse(base64UrlDecode(parts[0]).toString("utf8"));
    payload = JSON.parse(base64UrlDecode(parts[1]).toString("utf8"));
  } catch {
    return { ok: false, status: 401, error: "Invalid ID token encoding." };
  }

  if (header.alg !== "RS256" || !header.kid) {
    return { ok: false, status: 401, error: "Unsupported ID token algorithm." };
  }

  const certs = await getGooglePublicCerts();
  const certPem = certs[header.kid];
  if (!certPem) {
    return { ok: false, status: 401, error: "Unknown ID token signing key." };
  }

  const signedContent = `${parts[0]}.${parts[1]}`;
  const signature = base64UrlDecode(parts[2]);
  const verified = crypto.verify("RSA-SHA256", Buffer.from(signedContent), certPem, signature);
  if (!verified) {
    return { ok: false, status: 401, error: "Invalid ID token signature." };
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (!payload.exp || payload.exp <= nowSec || !payload.iat || payload.iat > nowSec + 300) {
    return { ok: false, status: 401, error: "ID token expired." };
  }

  const expectedProject = (process.env.FIREBASE_PROJECT_ID || "").trim();
  if (expectedProject && payload.aud !== expectedProject) {
    return { ok: false, status: 403, error: "ID token project mismatch." };
  }
  if (!payload.aud || payload.iss !== `https://securetoken.google.com/${payload.aud}`) {
    return { ok: false, status: 401, error: "Invalid ID token issuer." };
  }

  if (!payload.email_verified || String(payload.email || "").toLowerCase() !== AUTHORIZED_ADMIN_EMAIL) {
    return { ok: false, status: 403, error: "Unauthorized account." };
  }

  return { ok: true, email: payload.email };
}

async function handleAdminAction(req, res, action) {
  let authCheck;
  try {
    authCheck = await verifyFirebaseAdminToken(req);
  } catch {
    return sendJson(res, 502, { success: false, error: "Unable to verify admin authorization." });
  }
  if (!authCheck.ok) {
    return sendJson(res, authCheck.status, { success: false, error: authCheck.error });
  }

  let body;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    return sendJson(res, err.status || 400, { success: false, error: err.message });
  }

  const token = String(body.token || "").trim();
  if (!token || token.length < 20 || token.length > 4096) {
    return sendJson(res, 400, { success: false, error: "Invalid device registration token." });
  }

  const appsScriptUrl = (process.env.APPS_SCRIPT_URL || "").trim();
  const backendSecret = (process.env.BACKEND_SECRET || "").trim();
  if (!appsScriptUrl || !backendSecret || appsScriptUrl.includes("YOUR_DEPLOYMENT_ID")) {
    return sendJson(res, 503, { success: false, error: "Backend service is not configured yet." });
  }

  const payload = {
    secret: backendSecret,
    action,
    token,
    platform: String(body.platform || "web").slice(0, 32),
    deviceLabel: String(body.deviceLabel || "").slice(0, 64),
    adminEmail: authCheck.email
  };

  try {
    const upstream = await fetch(appsScriptUrl, {
      method: "POST",
      redirect: "follow",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    const text = await upstream.text();
    let parsed = null;
    try { parsed = JSON.parse(text); } catch { parsed = null; }

    if (!parsed || parsed.success !== true) {
      console.error(`[/api/admin/${action}] Upstream rejected (status=${upstream.status}).`);
      return sendJson(res, 502, {
        success: false,
        error: (parsed && (parsed.message || parsed.error)) || "Apps Script did not confirm device action."
      });
    }

    return sendJson(res, 200, { success: true, action });
  } catch (err) {
    console.error(`[/api/admin/${action}] Upstream error:`, err && err.message ? err.message : "unknown");
    return sendJson(res, 502, { success: false, error: "Unable to reach Apps Script backend." });
  }
}

async function handleAdminEnquiries(req, res) {
  let authCheck;
  try {
    authCheck = await verifyFirebaseAdminToken(req);
  } catch {
    return sendJson(res, 502, { success: false, error: "Unable to verify admin authorization." });
  }
  if (!authCheck.ok) {
    return sendJson(res, authCheck.status, { success: false, error: authCheck.error });
  }

  const appsScriptUrl = (process.env.APPS_SCRIPT_URL || "").trim();
  const backendSecret = (process.env.BACKEND_SECRET || "").trim();
  if (!appsScriptUrl || !backendSecret || appsScriptUrl.includes("YOUR_DEPLOYMENT_ID")) {
    return sendJson(res, 503, { success: false, error: "Backend service is not configured yet." });
  }

  try {
    const upstream = await fetch(appsScriptUrl, {
      method: "POST",
      redirect: "follow",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        secret: backendSecret,
        action: "get_enquiries",
        adminEmail: authCheck.email
      })
    });
    const text = await upstream.text();
    let parsed = null;
    try { parsed = JSON.parse(text); } catch { parsed = null; }

    if (!parsed || parsed.success !== true) {
      const upstreamMsg = parsed && (parsed.message || parsed.error);
      console.error(`[/api/admin/enquiries] Upstream rejected (status=${upstream.status}, message=${upstreamMsg || "non-json"}).`);
      const errorMsg =
        upstreamMsg === "Unable to process enquiry"
          ? "Apps Script deployment does not support enquiry dashboard actions yet. Please redeploy scripts/Code.gs as a New version."
          : upstreamMsg || "Unable to load enquiries from Google Sheets.";
      return sendJson(res, 502, {
        success: false,
        error: errorMsg
      });
    }
    return sendJson(res, 200, { success: true, enquiries: parsed.enquiries || [] });
  } catch (err) {
    console.error("[/api/admin/enquiries] Upstream error:", err && err.message ? err.message : "unknown");
    return sendJson(res, 502, { success: false, error: "Unable to reach Apps Script backend." });
  }
}

async function handleAdminEnquiryStatus(req, res) {
  let authCheck;
  try {
    authCheck = await verifyFirebaseAdminToken(req);
  } catch {
    return sendJson(res, 502, { success: false, error: "Unable to verify admin authorization." });
  }
  if (!authCheck.ok) {
    return sendJson(res, authCheck.status, { success: false, error: authCheck.error });
  }

  let body;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    return sendJson(res, err.status || 400, { success: false, error: err.message });
  }

  const enquiryId = String(body.enquiryId || "").trim();
  const status = String(body.status || "").trim();
  const allowed = ["New", "Contacted", "In Progress", "Completed"];
  if (!enquiryId || !allowed.includes(status)) {
    return sendJson(res, 400, { success: false, error: "Invalid enquiry ID or status." });
  }

  const appsScriptUrl = (process.env.APPS_SCRIPT_URL || "").trim();
  const backendSecret = (process.env.BACKEND_SECRET || "").trim();
  if (!appsScriptUrl || !backendSecret || appsScriptUrl.includes("YOUR_DEPLOYMENT_ID")) {
    return sendJson(res, 503, { success: false, error: "Backend service is not configured yet." });
  }

  try {
    const upstream = await fetch(appsScriptUrl, {
      method: "POST",
      redirect: "follow",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        secret: backendSecret,
        action: "update_enquiry_status",
        enquiryId,
        status,
        adminEmail: authCheck.email
      })
    });
    const text = await upstream.text();
    let parsed = null;
    try { parsed = JSON.parse(text); } catch { parsed = null; }

    if (!parsed || parsed.success !== true) {
      const upstreamMsg = parsed && (parsed.message || parsed.error);
      console.error(`[/api/admin/enquiry-status] Upstream rejected (status=${upstream.status}, message=${upstreamMsg || "non-json"}).`);
      const errorMsg =
        upstreamMsg === "Unable to process enquiry"
          ? "Apps Script deployment does not support status updates yet. Please redeploy scripts/Code.gs as a New version."
          : upstreamMsg || "Unable to update enquiry status.";
      return sendJson(res, 502, {
        success: false,
        error: errorMsg
      });
    }
    return sendJson(res, 200, { success: true, enquiryId, status });
  } catch (err) {
    console.error("[/api/admin/enquiry-status] Upstream error:", err && err.message ? err.message : "unknown");
    return sendJson(res, 502, { success: false, error: "Unable to reach Apps Script backend." });
  }
}

function serveStatic(req, res, pathname) {
  let relPath = decodeURIComponent(pathname.split("?")[0]);
  if (relPath === "/") relPath = "/index.html";
  if (relPath === "/admin/notifications" || relPath === "/admin/notifications/") {
    relPath = "/admin/notifications.html";
  }

  // Block hidden/sensitive files and directories from being served publicly
  const baseName = path.basename(relPath);
  const lowerRel = relPath.toLowerCase();
  const isBlockedSensitive =
    lowerRel.includes("/.") ||
    baseName.startsWith(".") ||
    lowerRel.startsWith("/scripts/") ||
    lowerRel === "/server.js" ||
    lowerRel === "/render.yaml" ||
    lowerRel === "/package.json" ||
    lowerRel === "/package-lock.json" ||
    (lowerRel.endsWith(".txt") && lowerRel !== "/robots.txt") ||
    /\.(pem|key|p12|pfx)$/i.test(lowerRel) ||
    lowerRel.includes("firebase-adminsdk") ||
    lowerRel.includes("service-account");
  if (isBlockedSensitive) {
    res.writeHead(404);
    res.end("Not found");
    return;
  }

  const absPath = path.normalize(path.join(ROOT, relPath));
  if (!absPath.startsWith(ROOT)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  fs.stat(absPath, (err, stats) => {
    if (err || !stats.isFile()) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }

    const ext = path.extname(absPath).toLowerCase();
    const mime = MIME_TYPES[ext] || "application/octet-stream";
    const size = stats.size;
    const range = req.headers.range;

    if (range) {
      const m = /^bytes=(\d+)-(\d*)$/.exec(range);
      if (m) {
        const start = Number(m[1]);
        const end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
        if (start <= end && start < size) {
          res.writeHead(206, {
            "Content-Type": mime,
            "Accept-Ranges": "bytes",
            "Content-Range": `bytes ${start}-${end}/${size}`,
            "Content-Length": end - start + 1
          });
          fs.createReadStream(absPath, { start, end }).pipe(res);
          return;
        }
      }
    }

    const headers = {
      "Content-Type": mime,
      "Accept-Ranges": "bytes",
      "Content-Length": size
    };
    if (relPath.startsWith("/admin/")) {
      headers["X-Robots-Tag"] = "noindex, nofollow";
    }
    if (relPath === "/admin/firebase-messaging-sw.js") {
      headers["Service-Worker-Allowed"] = "/admin/";
    }

    res.writeHead(200, headers);
    fs.createReadStream(absPath).pipe(res);
  });
}

const server = http.createServer((req, res) => {
  const urlPath = (req.url || "/").split("?")[0];
  if (urlPath === "/api/enquiry" && req.method === "POST") {
    handleEnquiry(req, res);
    return;
  }
  if (urlPath === "/api/admin/register-token" && req.method === "POST") {
    handleAdminAction(req, res, "register_device");
    return;
  }
  if (urlPath === "/api/admin/unregister-token" && req.method === "POST") {
    handleAdminAction(req, res, "unregister_device");
    return;
  }
  if (urlPath === "/api/admin/test-notification" && req.method === "POST") {
    handleAdminAction(req, res, "test_notification");
    return;
  }
  if (urlPath === "/api/admin/enquiries" && req.method === "GET") {
    handleAdminEnquiries(req, res);
    return;
  }
  if (urlPath === "/api/admin/enquiry-status" && req.method === "POST") {
    handleAdminEnquiryStatus(req, res);
    return;
  }
  if (req.method === "GET" || req.method === "HEAD") {
    serveStatic(req, res, urlPath);
    return;
  }
  res.writeHead(405);
  res.end("Method Not Allowed");
});

server.listen(PORT, HOST, () => {
  console.log(`Star Exteriors server running on http://${HOST}:${PORT}`);
});
