"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

import { ProfilePicker } from "@/components/profiles/ProfilePicker";
import {
  bootProfilesProxySync,
  ensureProfilesMigrated,
  hasUnlockedProfileSession,
  pullProfilesFromProxy,
  pushProfilesToProxy,
  subscribeProfiles,
} from "@/lib/profiles";

function needsProfileGate(pathname: string | null): boolean {
  if (!pathname) return true;
  // Watch-party guests / hosts join via /watch — no profile gate.
  if (pathname === "/watch" || pathname.startsWith("/watch/")) return false;
  return true;
}

/**
 * Blocks solo / desktop UI until a profile is selected (and PIN unlocked).
 */
export function ProfileGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [ready, setReady] = useState(false);
  const [unlocked, setUnlocked] = useState(false);

  useEffect(() => {
    ensureProfilesMigrated();
    const sync = () => setUnlocked(hasUnlockedProfileSession());
    sync();
    setReady(true);

    const signal = { cancelled: false };
    void bootProfilesProxySync({ signal });

    // Keep publishing / mirroring while the gate is up (proxy may start late).
    const id = window.setInterval(() => {
      if (signal.cancelled) return;
      const tv =
        Boolean(window.__OXIDE_TV__) ||
        document.documentElement.classList.contains("webos-tv");
      if (tv) {
        if (!hasUnlockedProfileSession()) {
          void pullProfilesFromProxy();
        }
      } else {
        void pushProfilesToProxy();
      }
    }, 4000);

    const unsub = subscribeProfiles(sync);
    return () => {
      signal.cancelled = true;
      window.clearInterval(id);
      unsub();
    };
  }, []);

  if (!needsProfileGate(pathname)) {
    return <>{children}</>;
  }

  if (!ready) {
    return <div className="oxide-profiles oxide-profiles-boot" aria-hidden />;
  }

  if (!unlocked) {
    return <ProfilePicker />;
  }

  return <>{children}</>;
}
