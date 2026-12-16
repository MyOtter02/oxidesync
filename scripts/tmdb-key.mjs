/**
 * Shared TMDB key resolution for desktop / webOS / CI builds.
 * Never commit real keys — use env (CI secret) or gitignored config.local.json.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(__dirname, "..");
export const LOCAL_CONFIG_PATH = path.join(
  REPO_ROOT,
  "webos",
  "data",
  "config.local.json"
);

const PLACEHOLDER_RE =
  /^(your_tmdb|changeme|todo|xxx|replace|example)/i;

/**
 * @param {{ required?: boolean }} [opts]
 * @returns {string}
 */
export function readTmdbKey(opts = {}) {
  const required = opts.required === true;
  const fromEnv =
    process.env.TMDB_API_KEY?.trim() ||
    process.env.NEXT_PUBLIC_TMDB_API_KEY?.trim() ||
    process.env.TMDB_READ_ACCESS_TOKEN?.trim() ||
    "";
  if (fromEnv && !PLACEHOLDER_RE.test(fromEnv)) return fromEnv;

  try {
    if (fs.existsSync(LOCAL_CONFIG_PATH)) {
      const json = JSON.parse(fs.readFileSync(LOCAL_CONFIG_PATH, "utf8"));
      const key =
        json.TMDB_API_KEY?.trim() ||
        json.TMDB_READ_ACCESS_TOKEN?.trim() ||
        "";
      if (key && !PLACEHOLDER_RE.test(key)) return key;
    }
  } catch {
    /* ignore */
  }

  if (required) {
    throw new Error(
      [
        "Missing TMDB API key for this build.",
        "Set TMDB_API_KEY in the environment (recommended for CI),",
        "or add TMDB_API_KEY to webos/data/config.local.json",
        "(see webos/data/config.example.json). config.local.json is gitignored.",
      ].join(" ")
    );
  }
  return "";
}

/**
 * Merge TMDB_API_KEY into gitignored webos/data/config.local.json so
 * sync/package steps can copy it into the desktop + TV bundles.
 * @param {string} [key]
 * @returns {string} absolute path written
 */
export function ensureLocalTmdbConfig(key = readTmdbKey({ required: true })) {
  let existing = {};
  try {
    if (fs.existsSync(LOCAL_CONFIG_PATH)) {
      existing = JSON.parse(fs.readFileSync(LOCAL_CONFIG_PATH, "utf8"));
    }
  } catch {
    existing = {};
  }

  const next = {
    ...existing,
    TMDB_API_KEY: key,
  };
  if (next.privacyEgress === undefined) next.privacyEgress = true;

  fs.mkdirSync(path.dirname(LOCAL_CONFIG_PATH), { recursive: true });
  fs.writeFileSync(LOCAL_CONFIG_PATH, `${JSON.stringify(next, null, 2)}\n`, "utf8");
  return LOCAL_CONFIG_PATH;
}

/** Env vars to pass into Next / cargo / child builds. */
export function tmdbBuildEnv(key = readTmdbKey({ required: true })) {
  return {
    TMDB_API_KEY: key,
    NEXT_PUBLIC_TMDB_API_KEY: key,
  };
}
