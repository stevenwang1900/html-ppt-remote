#!/usr/bin/env node
/**
 * Landing 演示页远程翻页控制服务（局域网）
 * iPhone: http://<Mac局域网IP>:3099/remote.html
 * Mac landing 页自动轮询 http://127.0.0.1:3099/getCmd
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import QRCode from "qrcode";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REMOTE_DIR = path.resolve(__dirname, "../remote");
const PORT = Number(process.env.REMOTE_CTRL_PORT || 3099);
const HOST = process.env.REMOTE_CTRL_HOST || "0.0.0.0";
const SLIDES_PORT = Number(process.env.SLIDES_PORT || 8080);

const cmdQueue = [];
const MAX_QUEUE = 200;
const state = { page: 0, total: 1, updatedAt: 0, inputFocused: false, viewport: null };

function enqueue(event) {
  if (event.type === "pointer" && (event.action === "move" || event.action === "drag")) {
    const last = cmdQueue[cmdQueue.length - 1];
    if (last && last.type === "pointer" && last.action === event.action) {
      cmdQueue[cmdQueue.length - 1] = event;
      return;
    }
  }
  cmdQueue.push(event);
  if (cmdQueue.length > MAX_QUEUE) cmdQueue.splice(0, cmdQueue.length - MAX_QUEUE);
}

function enqueuePage(key) {
  enqueue({ type: "page", key });
}

function lanAddresses() {
  const addrs = [];
  for (const ifaces of Object.values(os.networkInterfaces())) {
    if (!ifaces) continue;
    for (const iface of ifaces) {
      if (iface.family === "IPv4" && !iface.internal) addrs.push(iface.address);
    }
  }
  return addrs;
}

function primaryRemoteUrl() {
  const ips = lanAddresses();
  const host = ips[0] || "127.0.0.1";
  return `http://${host}:${PORT}/remote.html`;
}

function cors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
}

function send(res, status, body, type = "text/plain; charset=utf-8") {
  cors(res);
  res.writeHead(status, { "Content-Type": type });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  const pathname = url.pathname;

  if (req.method === "OPTIONS") {
    cors(res);
    res.writeHead(204);
    return res.end();
  }

  if (pathname === "/ctrl" && req.method === "GET") {
    const key = (url.searchParams.get("key") || "").trim();
    if (["prev", "next", "home"].includes(key) || key.startsWith("goto:")) {
      enqueuePage(key);
    }
    return send(res, 200, "ok");
  }

  if (pathname === "/ctrl/events" && req.method === "POST") {
    try {
      const raw = await readBody(req);
      const data = JSON.parse(raw || "{}");
      const events = Array.isArray(data.events) ? data.events : [];
      for (const ev of events) {
        if (!ev || typeof ev !== "object") continue;
        if (ev.type === "page" && typeof ev.key === "string") enqueuePage(ev.key);
        else if (ev.type === "pointer" && typeof ev.action === "string") enqueue(ev);
        else if (ev.type === "input" && typeof ev.text === "string") enqueue(ev);
      }
    } catch {
      /* ignore malformed body */
    }
    return send(res, 200, "ok");
  }

  if (pathname === "/getCmd" && req.method === "GET") {
    const events = cmdQueue.splice(0, cmdQueue.length);
    return send(res, 200, JSON.stringify({ events }), "application/json; charset=utf-8");
  }

  if (pathname === "/api/info" && req.method === "GET") {
    const ips = lanAddresses();
    const remoteUrl = primaryRemoteUrl();
    return send(
      res,
      200,
      JSON.stringify({ port: PORT, ips, remoteUrl }),
      "application/json; charset=utf-8",
    );
  }

  if (pathname === "/qr.svg" && req.method === "GET") {
    const target = (url.searchParams.get("url") || primaryRemoteUrl()).trim();
    try {
      const svg = await QRCode.toString(target, {
        type: "svg",
        margin: 1,
        width: 160,
        color: { dark: "#060B16", light: "#FFFFFF" },
      });
      cors(res);
      res.writeHead(200, { "Content-Type": "image/svg+xml; charset=utf-8" });
      return res.end(svg);
    } catch {
      return send(res, 500, "qr generation failed");
    }
  }

  if (pathname === "/api/state") {
    if (req.method === "GET") {
      return send(res, 200, JSON.stringify(state), "application/json; charset=utf-8");
    }
    if (req.method === "POST") {
      try {
        const raw = await readBody(req);
        const data = JSON.parse(raw || "{}");
        if (typeof data.page === "number") state.page = data.page;
        if (typeof data.total === "number") state.total = data.total;
        if (typeof data.inputFocused === "boolean") state.inputFocused = data.inputFocused;
        if (data.viewport && typeof data.viewport === "object") state.viewport = data.viewport;
        state.updatedAt = Date.now();
      } catch {
        /* ignore malformed body */
      }
      return send(res, 200, "ok");
    }
  }

  if (pathname === "/" || pathname === "/remote.html") {
    const file = path.join(REMOTE_DIR, "remote.html");
    fs.readFile(file, (err, data) => {
      if (err) return send(res, 500, "remote.html not found");
      cors(res);
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(data);
    });
    return;
  }

  send(res, 404, "not found");
});

function printStarted() {
  const ips = lanAddresses();
  console.log("\n  Remote control server (page / touch / voice)\n");
  console.log(`  Relay API:     http://127.0.0.1:${PORT}`);
  console.log(`  Phone UI:      http://<LAN-IP>:${PORT}/remote.html`);
  if (ips.length) {
    ips.forEach((ip) => console.log(`                 http://${ip}:${PORT}/remote.html`));
  } else {
    console.log("  (No LAN IPv4 detected — check network settings)");
  }
  console.log(`\n  Open slides:   http://127.0.0.1:${SLIDES_PORT}/\n`);
}

server.on("error", (err) => {
  if (err.code === "EADDRINUSE") {
    console.error(`\n  端口 ${PORT} 已被占用，遥控服务可能已在运行。`);
    console.error(`  结束旧进程: lsof -ti :${PORT} | xargs kill`);
    console.error(`  或换端口启动: REMOTE_CTRL_PORT=3100 npm run remote\n`);
    process.exit(1);
  }
  throw err;
});

server.listen(PORT, HOST, printStarted);
