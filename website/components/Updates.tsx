"use client";

import { useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { ArrowsClockwise, CheckCircle, WarningCircle } from "@phosphor-icons/react";

type CheckResponse = {
  ok: boolean;
  updateAvailable?: boolean;
  currentVersion?: string;
  latestVersion?: string | null;
  message?: string;
  install?: {
    url: string;
    name: string;
    size: number;
    platform: string;
  } | null;
  htmlUrl?: string | null;
  error?: string;
  example?: string;
};

export function Updates() {
  const reduce = useReducedMotion();
  const [version, setVersion] = useState("0.1.0");
  const [platform, setPlatform] = useState("darwin");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<CheckResponse | null>(null);

  async function runCheck(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setResult(null);
    try {
      const qs = new URLSearchParams({ version, platform });
      const res = await fetch(`/api/updates/check?${qs.toString()}`);
      const data = (await res.json()) as CheckResponse;
      setResult(data);
    } catch {
      setResult({ ok: false, error: "Network error talking to update API." });
    } finally {
      setLoading(false);
    }
  }

  return (
    <section id="updates" className="border-t border-accent/15 px-4 py-20 sm:px-6">
      <div className="mx-auto max-w-6xl">
        <motion.div
          initial={reduce ? false : { opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.3 }}
          transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
        >
          <h2 className="font-display text-2xl font-bold uppercase tracking-tight text-white sm:text-3xl">
            App update API
          </h2>
          <p className="mt-3 max-w-[58ch] text-base text-[color:var(--ox-text-muted)]">
            The desktop app (or any client) polls this site for newer GitHub releases and gets a direct install URL.
          </p>
        </motion.div>

        <div className="mt-10 grid gap-6 lg:grid-cols-2">
          <div className="ox-panel p-6">
            <h3 className="font-display text-sm font-bold uppercase tracking-wider text-white">
              Endpoints
            </h3>
            <ul className="mt-4 space-y-4 font-mono text-sm text-accent-glow">
              <li>
                <p className="text-[color:var(--ox-text-muted)]">Latest release</p>
                <code>GET /api/releases/latest</code>
              </li>
              <li>
                <p className="text-[color:var(--ox-text-muted)]">Update check</p>
                <code className="break-all">
                  GET /api/updates/check?version=0.1.0&amp;platform=darwin
                </code>
              </li>
            </ul>
            <pre className="ox-code mt-6 text-xs leading-relaxed">{`# Example from the Tauri app
const res = await fetch(
  \`\${UPDATE_BASE}/api/updates/check?version=\${APP_VERSION}&platform=darwin\`
);
const data = await res.json();
if (data.updateAvailable && data.install?.url) {
  // download data.install.url and install
}`}</pre>
          </div>

          <div className="ox-panel p-6">
            <h3 className="font-display text-sm font-bold uppercase tracking-wider text-white">
              Try it
            </h3>
            <form onSubmit={runCheck} className="mt-4 space-y-4">
              <label className="block">
                <span className="mb-1.5 block font-display text-[10px] font-bold uppercase tracking-wider text-gray-400">
                  Current version
                </span>
                <input
                  value={version}
                  onChange={(e) => setVersion(e.target.value)}
                  className="w-full rounded-xl border border-accent/30 bg-surface-overlay px-3 py-2.5 font-mono text-sm text-white outline-none focus:border-accent focus:shadow-cyber-glow"
                  placeholder="0.1.0"
                  required
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block font-display text-[10px] font-bold uppercase tracking-wider text-gray-400">
                  Platform
                </span>
                <select
                  value={platform}
                  onChange={(e) => setPlatform(e.target.value)}
                  className="w-full rounded-xl border border-accent/30 bg-surface-overlay px-3 py-2.5 font-mono text-sm text-white outline-none focus:border-accent focus:shadow-cyber-glow"
                >
                  <option value="darwin">darwin</option>
                  <option value="darwin-arm64">darwin-arm64</option>
                  <option value="darwin-x64">darwin-x64</option>
                  <option value="linux">linux</option>
                  <option value="windows">windows</option>
                  <option value="webos">webos</option>
                </select>
              </label>
              <button type="submit" className="ox-btn" disabled={loading}>
                <ArrowsClockwise
                  size={16}
                  weight="bold"
                  className={loading ? "animate-spin" : undefined}
                />
                {loading ? "Checking" : "Check for update"}
              </button>
            </form>

            {result ? (
              <div className="mt-5 rounded-xl border border-accent/25 bg-black/40 p-4">
                {!result.ok ? (
                  <p className="flex items-start gap-2 text-sm text-red-300">
                    <WarningCircle size={18} className="mt-0.5 shrink-0" />
                    {result.error}
                  </p>
                ) : (
                  <div className="space-y-2 text-sm">
                    <p className="flex items-start gap-2 text-gray-200">
                      {result.updateAvailable ? (
                        <ArrowsClockwise size={18} className="mt-0.5 shrink-0 text-accent-glow" />
                      ) : (
                        <CheckCircle size={18} className="mt-0.5 shrink-0 text-green-400" />
                      )}
                      {result.message}
                    </p>
                    <p className="font-mono text-xs text-[color:var(--ox-text-muted)]">
                      current {result.currentVersion} → latest{" "}
                      {result.latestVersion ?? "none"}
                    </p>
                    {result.install ? (
                      <a
                        href={result.install.url}
                        className="inline-flex font-mono text-xs text-accent-glow underline-offset-2 hover:underline"
                      >
                        {result.install.name}
                      </a>
                    ) : null}
                  </div>
                )}
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}
