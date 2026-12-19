const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { Registry } = require("./registry");

const registry = new Registry("ops");
const publicDir = path.join(__dirname, "..", "public");
const issuerSecret = process.env.ISSUER_SECRET || "ops-secret";
const SESSION_COOKIE = "desk_session";
const SESSION_TTL_SECONDS = 8 * 60 * 60;
const sessions = new Map();

const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
};

function secretsMatch(provided, expected) {
  if (typeof provided !== "string" || !provided) {
    return false;
  }
  const a = crypto.createHash("sha256").update(provided).digest();
  const b = crypto.createHash("sha256").update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

function parseCookies(header) {
  const cookies = {};
  if (!header) {
    return cookies;
  }
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) {
      continue;
    }
    const key = part.slice(0, idx).trim();
    const rawVal = part.slice(idx + 1).trim();
    if (!key) {
      continue;
    }
    try {
      cookies[key] = decodeURIComponent(rawVal);
    } catch (_error) {
      cookies[key] = rawVal;
    }
  }
  return cookies;
}

function getSessionToken(req) {
  const cookies = parseCookies(req && req.headers ? req.headers.cookie : "");
  return cookies[SESSION_COOKIE] || null;
}

function getSessionCaller(req) {
  const token = getSessionToken(req);
  if (!token) {
    return null;
  }
  const session = sessions.get(token);
  if (!session) {
    return null;
  }
  if (Date.now() > session.expiresAt) {
    sessions.delete(token);
    return null;
  }
  return session.caller;
}

function buildSessionCookie(value, maxAgeSeconds) {
  return `${SESSION_COOKIE}=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAgeSeconds}`;
}

function toNumber(value) {
  if (value == null || typeof value === "boolean") {
    return null;
  }
  if (typeof value === "string" && value.trim() === "") {
    return null;
  }
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function handle(action, payload, req) {
  payload = payload || {};

  if (action === "session") {
    const caller = getSessionCaller(req);
    return {
      status: 200,
      body: { authenticated: Boolean(caller), issuer: caller || null },
    };
  }

  if (action === "login") {
    if (!secretsMatch(payload.secret, issuerSecret)) {
      return { status: 401, body: { ok: false, error: "invalid issuer key" } };
    }
    const existing = getSessionToken(req);
    if (existing) {
      sessions.delete(existing);
    }
    const token = crypto.randomBytes(24).toString("hex");
    sessions.set(token, {
      caller: registry.issuer,
      expiresAt: Date.now() + SESSION_TTL_SECONDS * 1000,
    });
    return {
      status: 200,
      headers: { "Set-Cookie": buildSessionCookie(token, SESSION_TTL_SECONDS) },
      body: { ok: true, issuer: registry.issuer },
    };
  }

  if (action === "logout") {
    const token = getSessionToken(req);
    if (token) {
      sessions.delete(token);
    }
    return {
      status: 200,
      headers: { "Set-Cookie": buildSessionCookie("", 0) },
      body: { ok: true },
    };
  }

  if (action === "add") {
    const caller = getSessionCaller(req);
    if (!caller) {
      return { status: 401, body: { ok: false, error: "issuer sign-in required" } };
    }
    if (caller !== registry.issuer) {
      return { status: 403, body: { ok: false, error: "only issuer can add holders" } };
    }
    const holder = typeof payload.holder === "string" ? payload.holder.trim() : "";
    if (!holder) {
      return { status: 400, body: { ok: false, error: "non-empty holder id required" } };
    }
    const hasAllocation =
      payload.allocation !== undefined &&
      payload.allocation !== null &&
      !(typeof payload.allocation === "string" && payload.allocation.trim() === "");
    const parsedAllocation = hasAllocation ? toNumber(payload.allocation) : 100;
    if (parsedAllocation === null || parsedAllocation < 0) {
      return { status: 400, body: { ok: false, error: "allocation must be 0 or greater" } };
    }
    if (registry.findHolder(holder)) {
      return { status: 409, body: { ok: false, error: "holder already exists" } };
    }
    const added = registry.addHolder(
      caller,
      holder,
      parsedAllocation,
      payload.label || "",
      payload.status || "eligible"
    );
    if (!added) {
      return { status: 400, body: { ok: false, error: "unable to add holder" } };
    }
    return { status: 200, body: { ok: true } };
  }

  if (action === "pool") {
    return { status: 200, body: { pool: registry.pool } };
  }

  if (action === "issue") {
    const amount = toNumber(payload.amount);
    if (amount === null || amount <= 0) {
      return { status: 400, body: { ok: false, error: "amount must be greater than 0" } };
    }
    const result = registry.issue(amount);
    return { status: result.ok ? 200 : 400, body: result };
  }

  if (action === "redeem") {
    const holder = typeof payload.holder === "string" ? payload.holder.trim() : "";
    if (!holder) {
      return { status: 400, body: { ok: false, error: "holder id is required" } };
    }
    const amount = toNumber(payload.amount);
    if (amount === null || amount <= 0) {
      return { status: 400, body: { ok: false, error: "amount must be greater than 0" } };
    }
    const result = registry.redeem(holder, amount);
    return { status: result.ok ? 200 : 400, body: result };
  }

  if (action === "remaining") {
    const holder = typeof payload.holder === "string" ? payload.holder.trim() : "";
    if (!holder) {
      return { status: 400, body: { ok: false, error: "holder id is required" } };
    }
    const value = registry.remaining(holder);
    if (value === null) {
      return { status: 404, body: { ok: false, error: "holder not found" } };
    }
    return { status: 200, body: { ok: true, holder, remaining: value } };
  }

  if (action === "list") {
    return { status: 200, body: registry.getHolders() };
  }

  return { status: 200, body: null };
}

function send(res, status, body, type, extraHeaders) {
  if (Buffer.isBuffer(body)) {
    res.writeHead(status, Object.assign({ "Content-Type": type || "application/octet-stream" }, extraHeaders));
    res.end(body);
    return;
  }
  const data = typeof body === "string" ? body : JSON.stringify(body);
  res.writeHead(
    status,
    Object.assign({ "Content-Type": type || "application/json; charset=utf-8" }, extraHeaders)
  );
  res.end(data);
}

const server = http.createServer((req, res) => {
  if (req.method === "POST" && req.url === "/api") {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
    });
    req.on("end", () => {
      let body = {};
      try {
        body = raw ? JSON.parse(raw) : {};
      } catch (_error) {
        send(res, 400, { ok: false, error: "bad json" });
        return;
      }
      const result = handle(body.action, body, req);
      send(res, result.status, result.body, null, result.headers);
    });
    return;
  }

  if (req.method !== "GET") {
    send(res, 405, "method", "text/plain; charset=utf-8");
    return;
  }

  const urlPath = req.url === "/" ? "/index.html" : req.url.split("?")[0];
  const full = path.normalize(path.join(publicDir, urlPath));
  if (!full.startsWith(publicDir)) {
    send(res, 403, "no", "text/plain; charset=utf-8");
    return;
  }

  fs.readFile(full, (error, data) => {
    if (error) {
      send(res, 404, "not found", "text/plain; charset=utf-8");
      return;
    }
    send(res, 200, data, types[path.extname(full)] || "application/octet-stream");
  });
});

const port = Number(process.env.PORT) || 3000;
server.listen(port, "127.0.0.1", () => {
  const devHint = process.env.ISSUER_SECRET ? "" : " (dev issuer key: ops-secret)";
  console.log("desk on http://127.0.0.1:" + port + devHint);
});
