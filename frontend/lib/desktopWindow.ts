import { isDesktopApp } from "@/lib/desktop";

/** Enter / leave native Tauri fullscreen (and hide window chrome when possible). */
export async function setDesktopWatchFullscreen(enabled: boolean): Promise<void> {
  if (!isDesktopApp()) return;
  try {
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    const win = getCurrentWindow();
    await win.setFullscreen(enabled);
    try {
      await win.setDecorations(!enabled);
    } catch {
      /* decorations permission optional */
    }
  } catch {
    /* ignore — CSS / Fullscreen API still apply */
  }
}
