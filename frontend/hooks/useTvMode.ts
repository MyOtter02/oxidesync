"use client";

import { useEffect, useState } from "react";

import { isWebOsBuild } from "@/lib/webos";

function readTvNow(): boolean {
  if (process.env.NEXT_PUBLIC_DESKTOP === "1") return false;
  if (typeof window === "undefined") return false;
  if (window.__OXIDE_TV__) return true;
  if (document.documentElement.classList.contains("webos-tv")) return true;
  return isWebOsBuild();
}

/** Prefer the pre-hydration boot flag so the first client paint is already TV. */
export function useTvMode(): boolean {
  const [tv, setTv] = useState(readTvNow);

  useEffect(() => {
    const enabled = readTvNow();
    setTv(enabled);
    if (enabled) {
      document.documentElement.classList.add("webos-tv");
      window.__OXIDE_TV__ = 1;
      try {
        sessionStorage.setItem("oxide_tv", "1");
      } catch {
        /* ignore */
      }
    }
  }, []);

  return tv;
}
