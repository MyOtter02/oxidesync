import { isDesktopApp } from "@/lib/desktop";

/** Open a URL in the system browser (required in the Tauri desktop webview). */
export async function openExternal(url: string): Promise<void> {
  if (isDesktopApp()) {
    // Desktop UI loads from http://127.0.0.1 — Tauri IPC is unavailable there.
    // The in-process backend opens URLs via the OS instead.
    try {
      const res = await fetch("/api/open-external", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      if (res.ok || res.status === 204) {
        return;
      }
    } catch {
      // Fall through to Tauri / window.open.
    }

    if (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window) {
      try {
        const { open } = await import("@tauri-apps/plugin-shell");
        await open(url);
        return;
      } catch {
        // Fall through to window.open.
      }
    }
  }

  window.open(url, "_blank", "noopener,noreferrer");
}
