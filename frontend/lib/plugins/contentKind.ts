/**
 * Universal content routing for stream plugins.
 * Plugins declare `playContent` in registry; the host picks among enabled
 * providers without hardcoding plugin ids in app UI.
 */

import type { StreamPluginManifest, TitleRef } from "./types";

/** What a stream plugin is optimized to play. Default: general catalog. */
export type PlayContentKind = "anime" | "general";

export function normalizePlayContent(
  raw: unknown
): PlayContentKind[] {
  if (raw === "anime" || raw === "general") return [raw];
  if (Array.isArray(raw)) {
    const out: PlayContentKind[] = [];
    for (const item of raw) {
      if (item === "anime" || item === "general") out.push(item);
    }
    if (out.length) return [...new Set(out)];
  }
  return ["general"];
}

export function manifestPlayContent(
  manifest: Pick<StreamPluginManifest, "playContent">
): PlayContentKind[] {
  return normalizePlayContent(manifest.playContent);
}

export function manifestCoversContent(
  manifest: Pick<StreamPluginManifest, "playContent">,
  kind: PlayContentKind
): boolean {
  return manifestPlayContent(manifest).includes(kind);
}

/** Anime-focused plugins (can stay enabled alongside a general provider). */
export function isAnimeFocusedManifest(
  manifest: Pick<StreamPluginManifest, "playContent">
): boolean {
  const kinds = manifestPlayContent(manifest);
  return kinds.includes("anime") && !kinds.includes("general");
}

/** True when catalog signals point at anime (genres / language / script). */
export function titleLooksAnime(
  title: Pick<TitleRef, "contentKind" | "genres" | "originalLanguage" | "title">
): boolean {
  if (title.contentKind === "anime") return true;
  if (title.contentKind === "general") return false;
  const genres = (title.genres || []).map((g) =>
    String(g.name || g).toLowerCase()
  );
  const lang = String(title.originalLanguage || "").toLowerCase();
  if (genres.some((g) => g.includes("anime"))) return true;
  if (genres.includes("animation") && (lang === "ja" || lang === "zh" || lang === "ko")) {
    return true;
  }
  const name = String(title.title || "");
  // Hiragana / katakana / common CJK in the display title.
  if (/[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff]/.test(name)) return true;
  return false;
}

/**
 * Infer content kind from catalog signals (genres / language / explicit flag).
 * Prefer an explicit TitleRef.contentKind from the anime catalog when present.
 */
export function inferTitleContentKind(
  title: Pick<TitleRef, "contentKind" | "genres" | "originalLanguage" | "title">
): PlayContentKind {
  if (title.contentKind === "anime" || title.contentKind === "general") {
    return title.contentKind;
  }
  return titleLooksAnime(title) ? "anime" : "general";
}

/** Sort enabled stream plugins: matching content first, then preferred id. */
export function rankStreamPluginsForTitle<
  T extends { manifest: StreamPluginManifest; id?: string }
>(
  plugins: T[],
  kind: PlayContentKind,
  preferredGeneralId: string | null
): T[] {
  return [...plugins].sort((a, b) => {
    const aMatch = manifestCoversContent(a.manifest, kind) ? 0 : 1;
    const bMatch = manifestCoversContent(b.manifest, kind) ? 0 : 1;
    if (aMatch !== bMatch) return aMatch - bMatch;
    if (kind === "general" && preferredGeneralId) {
      const aPref = a.manifest.id === preferredGeneralId ? 0 : 1;
      const bPref = b.manifest.id === preferredGeneralId ? 0 : 1;
      if (aPref !== bPref) return aPref - bPref;
    }
    return a.manifest.id.localeCompare(b.manifest.id);
  });
}
