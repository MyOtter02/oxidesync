"use client";

import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  AppleLogo,
  DownloadSimple,
  WindowsLogo,
} from "@phosphor-icons/react";
import type { NormalizedRelease, ReleaseAsset } from "@/lib/github";

type LatestResponse = {
  ok: boolean;
  release: NormalizedRelease | null;
  releasesUrl?: string;
  message?: string;
};

function pickMac(assets: ReleaseAsset[]) {
  return (
    assets.find((a) => a.platform === "darwin-arm64") ||
    assets.find((a) => a.platform === "darwin-x64") ||
    assets.find((a) => a.platform === "darwin") ||
    assets.find((a) => a.name.toLowerCase().endsWith(".dmg")) ||
    null
  );
}

function pickWindows(assets: ReleaseAsset[]) {
  return (
    assets.find(
      (a) =>
        a.platform === "windows" &&
        (a.name.toLowerCase().includes("setup") ||
          a.name.toLowerCase().endsWith(".exe") ||
          a.name.toLowerCase().endsWith(".msi"))
    ) ||
    assets.find((a) => a.platform === "windows") ||
    assets.find((a) => {
      const n = a.name.toLowerCase();
      return n.endsWith(".exe") || n.endsWith(".msi") || n.includes("windows");
    }) ||
    null
  );
}

function PlatformCard({
  title,
  icon,
  asset,
  releaseUrl,
  loading,
  error,
  emptyLabel,
}: {
  title: string;
  icon: React.ReactNode;
  asset: ReleaseAsset | null;
  releaseUrl: string | null;
  loading: boolean;
  error: string | null;
  emptyLabel: string;
}) {
  return (
    <div className="ox-panel flex flex-col gap-5 p-6">
      <div className="flex items-center gap-3">
        {icon}
        <h3 className="font-display text-sm font-bold uppercase tracking-wider text-white">
          {title}
        </h3>
      </div>

      {error ? <p className="text-sm text-red-300">{error}</p> : null}

      {loading && !error ? (
        <div className="h-24 animate-pulse rounded-xl bg-surface-overlay/80" />
      ) : null}

      {!loading && !error && asset ? (
        <>
          <p className="text-sm text-[color:var(--ox-text-muted)]">
            One click install — no terminal required.
          </p>
          <a href={asset.downloadUrl} className="ox-btn w-fit">
            <DownloadSimple size={16} weight="bold" />
            Download {asset.name}
          </a>
          <p className="font-mono text-[11px] text-[color:var(--ox-text-muted)]">
            {(asset.size / (1024 * 1024)).toFixed(1)} MB
          </p>
        </>
      ) : null}

      {!loading && !error && !asset ? (
        <>
          <p className="text-sm text-[color:var(--ox-text-muted)]">{emptyLabel}</p>
          {releaseUrl ? (
            <a
              href={releaseUrl}
              target="_blank"
              rel="noreferrer"
              className="ox-btn-ghost w-fit"
            >
              <DownloadSimple size={16} weight="bold" />
              Open GitHub Releases
            </a>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

export function Install() {
  const reduce = useReducedMotion();
  const [latest, setLatest] = useState<LatestResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/releases/latest")
      .then(async (res) => {
        const data = (await res.json()) as LatestResponse;
        if (!cancelled) {
          if (!res.ok || !data.ok) {
            setError("Could not load releases.");
            return;
          }
          setLatest(data);
        }
      })
      .catch(() => {
        if (!cancelled) setError("Could not load releases.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const assets = latest?.release?.assets ?? [];
  const macAsset = pickMac(assets);
  const windowsAsset = pickWindows(assets);
  const releaseUrl =
    latest?.release?.htmlUrl ||
    latest?.releasesUrl ||
    "https://github.com/WonderWeasel01/oxidesync/releases";
  const loading = !latest && !error;

  return (
    <section id="install" className="relative z-10 border-t border-accent/15 px-4 py-24 sm:px-6">
      <div className="mx-auto max-w-6xl">
        <motion.div
          initial={reduce ? false : { opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.3 }}
          transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
        >
          <h2 className="font-display text-2xl font-bold uppercase tracking-tight text-white sm:text-3xl">
            Install and host tonight
          </h2>
          <p className="mt-3 max-w-[52ch] text-base text-[color:var(--ox-text-muted)]">
            Download Oxidesync for your computer. Double-click to install — no
            commands, no setup scripts.
          </p>
          {latest?.release ? (
            <p className="mt-2 font-mono text-xs text-accent-glow">
              Latest release {latest.release.tag}
            </p>
          ) : null}
        </motion.div>

        <div className="mt-10 grid gap-6 md:grid-cols-2">
          <PlatformCard
            title="Desktop (macOS)"
            icon={
              <AppleLogo size={24} weight="fill" className="text-accent-glow" />
            }
            asset={macAsset}
            releaseUrl={releaseUrl}
            loading={loading}
            error={error}
            emptyLabel="macOS installer not attached to this release yet."
          />
          <PlatformCard
            title="Desktop (Windows)"
            icon={
              <WindowsLogo size={24} weight="fill" className="text-accent-glow" />
            }
            asset={windowsAsset}
            releaseUrl={releaseUrl}
            loading={loading}
            error={error}
            emptyLabel="Windows installer not attached to this release yet."
          />
        </div>
      </div>
    </section>
  );
}
