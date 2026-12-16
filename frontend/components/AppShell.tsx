"use client";

import { useEffect, useState } from "react";

import { ProfileGate } from "@/components/profiles/ProfileGate";
import { StartupSplash } from "@/components/StartupSplash";
import { UpdateBanner } from "@/components/UpdateBanner";
import { TvLaunchParams } from "@/components/solo/TvLaunchParams";
import { isDesktopApp } from "@/lib/desktop";
import { isNgrokHost } from "@/lib/ngrok";
import { bootPluginHost } from "@/lib/plugins";
import { bootPlaybackPrefsProxySync } from "@/lib/playbackPrefs";
import {
  bootProfilesProxySync,
  ensureProfilesMigrated,
  hasUnlockedProfileSession,
} from "@/lib/profiles";
import { hasShownStartupSplashThisSession } from "@/lib/startupSplash";

interface AppShellProps {
  children: React.ReactNode;
}

function shouldOfferStartupSplash(): boolean {
  if (typeof window === "undefined") return false;
  return isDesktopApp() || isNgrokHost(window.location.hostname);
}

/**
 * Never gate the whole app behind a blank overlay.
 * Static desktop export used to SSR `showSplash === null` as a full-screen
 * surface with no children — if hydration stalled, the window stayed white/blank
 * and dock links were unreachable under z-9999.
 */
export function AppShell({ children }: AppShellProps) {
  const [showSplash, setShowSplash] = useState(false);

  useEffect(() => {
    ensureProfilesMigrated();
    void bootProfilesProxySync();
    void bootPlaybackPrefsProxySync();
    // Load plugins only after a profile session is active.
    if (!hasUnlockedProfileSession()) return;
    void bootPluginHost().catch((err) => {
      console.error("[plugins] boot failed", err);
    });
  }, []);

  useEffect(() => {
    if (!shouldOfferStartupSplash()) return;
    if (hasShownStartupSplashThisSession()) return;
    setShowSplash(true);
  }, []);

  return (
    <>
      <TvLaunchParams />
      <ProfileGate>{children}</ProfileGate>
      <UpdateBanner />
      {showSplash && (
        <StartupSplash onComplete={() => setShowSplash(false)} />
      )}
    </>
  );
}
