"use client";

import { useEffect } from "react";

import { isWebOsPackaged, resolveWebOsUrl, withTvParam } from "@/lib/webos";

/** Discover was replaced by Movies in the dock — keep old links working. */
export default function SoloDiscoverRedirectPage() {
  useEffect(() => {
    const path = "/solo/movies/";
    const target = isWebOsPackaged()
      ? resolveWebOsUrl(path)
      : withTvParam(path);
    window.location.replace(target);
  }, []);

  return (
    <main className="solo-state">
      <p className="solo-muted">Opening Movies…</p>
    </main>
  );
}
