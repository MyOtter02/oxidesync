import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { syncBundledResources } from "./sync-resources.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "../..");
const desktop = path.resolve(__dirname, "..");
const frontendDest = path.join(desktop, "src-tauri", "resources", "frontend");
const backendDir = path.join(root, "backend");
const backendUrl = "http://127.0.0.1:8080";

process.env.CARGO_TARGET_DIR = path.join(root, "backend", "target");

function run(cmd, args, cwd = root, env = process.env) {
  const result = spawnSync(cmd, args, { cwd, stdio: "inherit", env });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

function stopProcess(child) {
  if (!child || child.killed) return;
  child.kill("SIGTERM");
}

async function backendIsUp() {
  try {
    const res = await fetch(`${backendUrl}/health`, {
      signal: AbortSignal.timeout(1500),
    });
    if (!res.ok) return false;
    // Avoid false positives from other apps on :8080 (e.g. rustpie-server).
    const body = (await res.text()).trim();
    return body === "ok";
  } catch {
    return false;
  }
}

async function backendServesBundledFrontend() {
  try {
    const res = await fetch(`${backendUrl}/`, { signal: AbortSignal.timeout(1500) });
    const text = await res.text().catch(() => "");
    if (!res.ok) return false;
    if (text.includes("Frontend proxy fejl")) return false;
    if (text.includes("Static frontend not configured")) return false;
    return true;
  } catch {
    return false;
  }
}

function listPort8080Pids() {
  try {
    const result = spawnSync("lsof", ["-ti", "tcp:8080"], {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    return (result.stdout || "")
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

function describePort8080() {
  try {
    const result = spawnSync("lsof", ["-nP", "-iTCP:8080", "-sTCP:LISTEN"], {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    return (result.stdout || "").trim();
  } catch {
    return "";
  }
}

async function killPort8080() {
  const pids = listPort8080Pids();
  if (pids.length === 0) return;

  console.log(`Frigør :8080 (PID ${pids.join(", ")})...`);
  for (const pid of pids) {
    try {
      process.kill(Number(pid), "SIGTERM");
    } catch {
      /* ignore */
    }
  }

  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 100));
    if (listPort8080Pids().length === 0) return;
  }

  for (const pid of listPort8080Pids()) {
    try {
      process.kill(Number(pid), "SIGKILL");
    } catch {
      /* ignore */
    }
  }
  await new Promise((r) => setTimeout(r, 200));
}

async function waitForBackend(maxAttempts = 60) {
  for (let i = 0; i < maxAttempts; i++) {
    if (await backendIsUp()) return;
    await new Promise((r) => setTimeout(r, 500));
  }
  const listeners = describePort8080();
  console.error(
    "Backend svarer ikke på :8080 — tjek at porten er fri og at cargo run virker i backend/"
  );
  if (listeners) {
    console.error(`Processer på :8080:\n${listeners}`);
  }
  process.exit(1);
}

function readTmdbKey() {
  if (process.env.TMDB_API_KEY?.trim()) return process.env.TMDB_API_KEY.trim();
  if (process.env.NEXT_PUBLIC_TMDB_API_KEY?.trim()) {
    return process.env.NEXT_PUBLIC_TMDB_API_KEY.trim();
  }
  const localPath = path.join(root, "webos", "data", "config.local.json");
  try {
    if (fs.existsSync(localPath)) {
      const json = JSON.parse(fs.readFileSync(localPath, "utf8"));
      if (json.TMDB_API_KEY?.trim()) return json.TMDB_API_KEY.trim();
    }
  } catch {
    /* ignore */
  }
  return "";
}

function startBackend() {
  const ngrokBin = path.join(backendDir, "assets", "ngrok-darwin-arm64");
  const tmdbKey = readTmdbKey();
  const env = {
    ...process.env,
    HOST: "127.0.0.1",
    PORT: "8080",
    BASE_URL: backendUrl,
    TUNNEL_TARGET: "127.0.0.1:8080",
    STATIC_FRONTEND_DIR: frontendDest,
    NGROK_BIN: fs.existsSync(ngrokBin)
      ? ngrokBin
      : path.join(backendDir, "assets", "ngrok"),
    ...(tmdbKey
      ? { TMDB_API_KEY: tmdbKey, NEXT_PUBLIC_TMDB_API_KEY: tmdbKey }
      : {}),
  };

  const child = spawn("cargo", ["run", "-q"], {
    cwd: backendDir,
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });

  child.stdout?.on("data", (chunk) => process.stdout.write(chunk));
  child.stderr?.on("data", (chunk) => process.stderr.write(chunk));
  child.on("exit", (code) => {
    if (code && code !== 0 && !child.killed) {
      console.error(`Backend stopped unexpectedly (exit ${code})`);
    }
  });

  return child;
}

console.log("Dev setup: building debug backend (linked into app)...");
run("cargo", ["build"], backendDir);

const tmdbForBuild = readTmdbKey();
console.log("Building desktop frontend (static export, Solo desktop UI)...");
run("npm", ["run", "build:desktop"], path.join(root, "frontend"), {
  ...process.env,
  ...(tmdbForBuild
    ? {
        TMDB_API_KEY: tmdbForBuild,
        NEXT_PUBLIC_TMDB_API_KEY: tmdbForBuild,
      }
    : {}),
});

syncBundledResources();

let backend = null;
if (await backendIsUp()) {
  if (await backendServesBundledFrontend()) {
    console.log("Backend kører allerede på :8080");
  } else {
    console.log("Backend kører, men serverer ikke bundled frontend — genstarter...");
    await killPort8080();
    backend = startBackend();
    await waitForBackend();
    console.log("Backend klar.");
  }
} else {
  // Another app (e.g. rustpie on *:8080) can steal health checks even if
  // Oxidesync binds 127.0.0.1:8080 — always free the port first.
  await killPort8080();
  console.log("Starting backend on :8080 (Tauri dev venter på denne)...");
  backend = startBackend();
  await waitForBackend();
  console.log("Backend klar.");
}

console.log("Starting Oxidesync...");

const tauriCli = path.join(desktop, "node_modules", ".bin", "tauri");
if (!fs.existsSync(tauriCli)) {
  console.error("Tauri CLI mangler. Kør `npm install` i tauri/.");
  process.exit(1);
}

const tauri = spawn(tauriCli, ["dev"], {
  cwd: desktop,
  stdio: "inherit",
  env: process.env,
});

const shutdown = () => {
  stopProcess(tauri);
  stopProcess(backend);
  process.exit(0);
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

tauri.on("exit", (code, signal) => {
  stopProcess(backend);
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 0);
});
