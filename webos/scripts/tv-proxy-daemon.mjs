#!/usr/bin/env node
/**
 * Start/stop OxideSolo TV proxy as a background daemon.
 * Survives Cursor / terminal / Oxidesync quit — as long as the Mac is awake
 * on the LAN, the TV can keep streaming.
 *
 *   node webos/scripts/tv-proxy-daemon.mjs start
 *   node webos/scripts/tv-proxy-daemon.mjs stop
 *   node webos/scripts/tv-proxy-daemon.mjs status
 *   node webos/scripts/tv-proxy-daemon.mjs install-login
 *   node webos/scripts/tv-proxy-daemon.mjs uninstall-login
 */
import { spawn, execSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  writeFileSync,
  unlinkSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createConnection } from "node:net";
import { networkInterfaces, homedir } from "node:os";

const __dirname = dirname(fileURLToPath(import.meta.url));
const webosDir = join(__dirname, "..");
const root = join(webosDir, "..");
const script = join(__dirname, "serve-tv.mjs");
const dataDir = join(webosDir, "data");
const pidFile = join(dataDir, ".tv-proxy.pid");
const logDir = join(webosDir, "logs");
const logFile = join(logDir, "tv-proxy.log");
const port = Number(process.env.TV_PORT || 3005);
const label = "com.oxidesync.tv-proxy";
const plistPath = join(homedir(), "Library/LaunchAgents", `${label}.plist`);

function lanIp() {
  if (process.env.TV_HOST?.trim()) return process.env.TV_HOST.trim();
  try {
    const nets = networkInterfaces();
    for (const entries of Object.values(nets)) {
      for (const net of entries || []) {
        if (net.family === "IPv4" && !net.internal) return net.address;
      }
    }
  } catch {
    /* restricted environments */
  }
  return "127.0.0.1";
}

function readPid() {
  try {
    const n = Number(readFileSync(pidFile, "utf8").trim());
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

function pidAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function portOpen(p = port) {
  return new Promise((resolve) => {
    const sock = createConnection({ host: "127.0.0.1", port: p });
    const done = (ok) => {
      try {
        sock.destroy();
      } catch {
        /* ignore */
      }
      resolve(ok);
    };
    sock.setTimeout(400);
    sock.on("connect", () => done(true));
    sock.on("timeout", () => done(false));
    sock.on("error", () => done(false));
  });
}

function killPid(pid) {
  try {
    process.kill(pid, "SIGTERM");
  } catch {
    /* ignore */
  }
  try {
    execSync(
      `kill -TERM ${pid} 2>/dev/null; sleep 0.35; kill -0 ${pid} 2>/dev/null && kill -KILL ${pid} 2>/dev/null; true`,
      { stdio: "ignore" }
    );
  } catch {
    /* ignore */
  }
}

function freePort() {
  try {
    const out = execSync(`lsof -i :${port} -t 2>/dev/null || true`, {
      encoding: "utf8",
    }).trim();
    if (!out) return;
    for (const line of out.split("\n")) {
      const pid = Number(line.trim());
      if (pid > 0) killPid(pid);
    }
  } catch {
    /* ignore */
  }
}

function writeHostedOrigin() {
  const origin = `http://${lanIp()}:${port}`;
  const configPath = join(dataDir, "config.local.json");
  let json = {};
  try {
    json = JSON.parse(readFileSync(configPath, "utf8"));
  } catch {
    json = {};
  }
  json.HOSTED_ORIGIN = origin;
  writeFileSync(configPath, `${JSON.stringify(json, null, 2)}\n`);
  return origin;
}

async function status() {
  const pid = readPid();
  const alive = pid ? pidAlive(pid) : false;
  const listening = await portOpen();
  console.log(
    JSON.stringify(
      {
        running: listening,
        pid: alive ? pid : null,
        port,
        origin: `http://${lanIp()}:${port}`,
        log: logFile,
        pidFile,
        launchAgent: existsSync(plistPath),
      },
      null,
      2
    )
  );
}

async function start() {
  if (!existsSync(script)) {
    console.error(`Missing ${script}`);
    process.exit(1);
  }

  if (await portOpen()) {
    const existing = readPid();
    if (existing && pidAlive(existing)) {
      console.log(`TV proxy already running (pid ${existing})`);
      console.log(`  http://${lanIp()}:${port}`);
      return;
    }
    console.log(`Port ${port} busy — reclaiming…`);
    freePort();
    await new Promise((r) => setTimeout(r, 400));
  }

  mkdirSync(logDir, { recursive: true });
  mkdirSync(dataDir, { recursive: true });
  const outFd = openSync(logFile, "a");
  const origin = writeHostedOrigin();

  // detached + unref: survives Cursor/terminal SIGHUP
  const child = spawn(process.execPath, [script, "--no-build"], {
    cwd: root,
    detached: true,
    stdio: ["ignore", outFd, outFd],
    env: {
      ...process.env,
      TV_PORT: String(port),
      // DDoS-Guard fronts use self-signed certs; Mac resolve + HLS proxy must still reach them.
      NODE_TLS_REJECT_UNAUTHORIZED: "0",
      // Cursor sandboxes inject a broken PLAYWRIGHT_BROWSERS_PATH — prefer the real user cache.
      PLAYWRIGHT_BROWSERS_PATH:
        process.env.PLAYWRIGHT_BROWSERS_PATH &&
        !String(process.env.PLAYWRIGHT_BROWSERS_PATH).includes("cursor-sandbox-cache")
          ? process.env.PLAYWRIGHT_BROWSERS_PATH
          : join(homedir(), "Library/Caches/ms-playwright"),
    },
  });
  child.unref();
  writeFileSync(pidFile, `${child.pid}\n`);

  let ok = false;
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 250));
    if (await portOpen()) {
      ok = true;
      break;
    }
  }
  if (!ok) {
    console.error("TV proxy failed to bind. Check logs:");
    console.error(`  ${logFile}`);
    process.exit(1);
  }

  console.log(`TV proxy daemon started (pid ${child.pid})`);
  console.log(`  UI / HLS: ${origin}/solo/?tv=1`);
  console.log(`  Log:      ${logFile}`);
  console.log("  Survives Cursor/terminal quit. Mac must stay awake on Wi‑Fi.");
}

async function stop() {
  const pid = readPid();
  if (pid && pidAlive(pid)) killPid(pid);
  freePort();
  try {
    unlinkSync(pidFile);
  } catch {
    /* ignore */
  }
  console.log("TV proxy stopped");
}

function installLogin() {
  mkdirSync(dirname(plistPath), { recursive: true });
  const node = process.execPath;
  const daemon = join(__dirname, "tv-proxy-daemon.mjs");
  const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${label}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${node}</string>
    <string>${daemon}</string>
    <string>start</string>
  </array>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <false/>
  <key>WorkingDirectory</key>
  <string>${root}</string>
  <key>StandardOutPath</key>
  <string>${logFile}</string>
  <key>StandardErrorPath</key>
  <string>${logFile}</string>
</dict>
</plist>
`;
  writeFileSync(plistPath, plist);
  try {
    execSync(`launchctl unload "${plistPath}" 2>/dev/null; true`, {
      stdio: "ignore",
    });
  } catch {
    /* ignore */
  }
  execSync(`launchctl load "${plistPath}"`);
  console.log(`Installed login item: ${plistPath}`);
  console.log("TV proxy starts automatically when you log in.");
}

function uninstallLogin() {
  if (!existsSync(plistPath)) {
    console.log("No login item installed");
    return;
  }
  try {
    execSync(`launchctl unload "${plistPath}" 2>/dev/null; true`, {
      stdio: "ignore",
    });
  } catch {
    /* ignore */
  }
  unlinkSync(plistPath);
  console.log("Removed login item");
}

const cmd = process.argv[2] || "status";
if (cmd === "start") await start();
else if (cmd === "stop") await stop();
else if (cmd === "status") await status();
else if (cmd === "install-login") installLogin();
else if (cmd === "uninstall-login") uninstallLogin();
else {
  console.error(
    "Usage: tv-proxy-daemon.mjs start|stop|status|install-login|uninstall-login"
  );
  process.exit(1);
}
