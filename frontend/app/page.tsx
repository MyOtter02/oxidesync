"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import { AppLink } from "@/components/AppLink";
import { AppLogo } from "@/components/AppLogo";
import { CyberDecor } from "@/components/CyberDecor";
import { CyberWindow } from "@/components/CyberWindow";
import { JoinCodeInput, CODE_LENGTH } from "@/components/JoinCodeInput";
import { NgrokSetup, getStoredNgrokToken } from "@/components/NgrokSetup";
import { createRoom, resolveJoinCode } from "@/lib/api";
import { isDesktopApp } from "@/lib/desktop";
import { navigateToWatch, consumeHomeFlash } from "@/lib/navigate";
import { normalizeServerMessage } from "@/lib/normalizeServerMessage";
import { withNgrokSkip } from "@/lib/ngrok";

export default function HomePage() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [joinCode, setJoinCode] = useState("");
  const [ngrokToken, setNgrokToken] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [desktop, setDesktop] = useState(
    () => process.env.NEXT_PUBLIC_DESKTOP === "1"
  );
  const [bootingDesktop, setBootingDesktop] = useState(
    () => process.env.NEXT_PUBLIC_DESKTOP === "1"
  );

  useEffect(() => {
    const isDesktop = isDesktopApp() || process.env.NEXT_PUBLIC_DESKTOP === "1";
    setDesktop(isDesktop);
    if (isDesktop) {
      // Soft client route — full location.replace races Tauri navigate and
      // blanks the macOS WebKit webview (PolicyIgnore).
      if (!window.location.pathname.startsWith("/solo")) {
        router.replace("/solo/");
      }
      return;
    }
    setBootingDesktop(false);
    setNgrokToken(getStoredNgrokToken());
    const flash = consumeHomeFlash();
    if (flash) setNotice(normalizeServerMessage(flash));
  }, [router]);

  const handleCreate = async () => {
    const token = ngrokToken.trim();
    if (!token) {
      setError("Enter your ngrok authtoken to create a share link");
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const room = await createRoom(token);
      sessionStorage.setItem(`host_key_${room.room_id}`, room.host_key);
      if (room.share_url) {
        sessionStorage.setItem(`share_url_${room.room_id}`, room.share_url);
      }
      if (room.tunnel_error) {
        sessionStorage.setItem(
          `tunnel_error_${room.room_id}`,
          room.tunnel_error
        );
      }
      navigateToWatch(room.room_id, room.join_code);
    } catch (e) {
      setError(
        e instanceof Error
          ? normalizeServerMessage(e.message)
          : "Could not create room"
      );
      setLoading(false);
    }
  };

  const handleJoin = async (code?: string) => {
    const resolved = (code ?? joinCode).toUpperCase();
    if (resolved.length !== CODE_LENGTH) return;

    setJoining(true);
    setError(null);
    try {
      const result = await resolveJoinCode(resolved);
      const onLocal =
        window.location.hostname === "localhost" ||
        window.location.hostname === "127.0.0.1";
      if (result.public_url && onLocal) {
        window.location.href = withNgrokSkip(
          `${result.public_url}/watch/${result.room_id}?code=${result.join_code}`
        );
        return;
      }
      navigateToWatch(result.room_id, result.join_code);
    } catch (e) {
      setError(
        e instanceof Error ? normalizeServerMessage(e.message) : "Invalid code"
      );
      setJoining(false);
    }
  };

  if (bootingDesktop || desktop) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-black text-white/70">
        <p className="font-mono text-sm tracking-wide">Opening catalog…</p>
      </main>
    );
  }

  return (
    <main className="cyber-page-bg flex min-h-screen flex-col items-center justify-center p-6">
      <CyberDecor />

      <div className="relative z-10 w-full max-w-md space-y-6">
        <div className="text-center">
          <div className="mb-3 flex justify-center">
            <AppLogo
              size={96}
              className="mx-auto drop-shadow-[0_8px_24px_rgba(43,80,192,0.25)]"
            />
          </div>
          <p className="cyber-tagline">Watch together in sync</p>
          <p className="mt-2 font-body text-sm text-gray-400">
            Share a temporary ngrok link with friends
          </p>
        </div>

        <CyberWindow title="SESSION_INIT.EXE" variant="dark">
          <NgrokSetup
            value={ngrokToken}
            onChange={setNgrokToken}
            disabled={loading}
          />

          <button
            type="button"
            onClick={handleCreate}
            disabled={loading || !ngrokToken.trim()}
            className="cyber-btn mt-4 w-full"
          >
            {loading ? "Creating..." : "Create new room"}
          </button>

          <AppLink
            href="/solo/"
            className="cyber-btn-secondary mt-3 flex w-full justify-center"
          >
            Browse catalog
          </AppLink>

          <div className="cyber-divider">
            <span className="cyber-divider-label">or</span>
          </div>

          <div className="space-y-4">
            <p className="text-center font-display text-[10px] font-semibold uppercase tracking-[0.2em] text-accent-glow">
              Enter room code from host
            </p>
            <JoinCodeInput
              value={joinCode}
              onChange={setJoinCode}
              onComplete={handleJoin}
              disabled={joining}
            />
            <button
              type="button"
              onClick={() => handleJoin()}
              disabled={joining || joinCode.length !== CODE_LENGTH}
              className="cyber-btn-secondary w-full disabled:opacity-40"
            >
              {joining ? "Connecting..." : "Join room"}
            </button>
          </div>

          {notice && (
            <p className="mt-4 border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 text-center font-mono text-xs text-amber-300">
              {notice}
            </p>
          )}

          {error && (
            <p className="mt-4 text-center font-mono text-xs text-red-400">
              {error}
            </p>
          )}
        </CyberWindow>

        <p className="text-center font-mono text-[9px] uppercase tracking-[0.35em] text-gray-600">
          oxide sync // cyberworld 2000
        </p>
      </div>
    </main>
  );
}
