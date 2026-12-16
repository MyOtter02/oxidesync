import type {
  PlaySource,
  StreamPlugin,
  StreamPluginManifest,
  TitleRef,
} from "./types";

function fillTemplate(
  template: string,
  title: TitleRef
): string {
  return template
    .replaceAll("{id}", String(title.id))
    .replaceAll("{season}", String(title.season ?? 1))
    .replaceAll("{episode}", String(title.episode ?? 1))
    .replaceAll("{media}", title.media);
}

/** Build a stream plugin from reviewed declarative JSON (no custom JS). */
export function createDeclarativePlugin(
  manifest: StreamPluginManifest
): StreamPlugin | null {
  if (!manifest.resolve?.movie || !manifest.resolve?.tv) return null;

  return {
    manifest,
    async resolvePlay(title): Promise<PlaySource | null> {
      const template =
        title.media === "tv" ? manifest.resolve!.tv : manifest.resolve!.movie;
      const url = fillTemplate(template, title);
      if (!/^https:\/\//i.test(url)) return null;
      return {
        kind: "embed",
        url,
        providerId: manifest.id,
        title: title.title,
      };
    },
    isEmbedUrl(url: string) {
      try {
        const movieHost = new URL(
          fillTemplate(manifest.resolve!.movie, {
            media: "movie",
            id: 1,
          })
        ).hostname;
        const tvHost = new URL(
          fillTemplate(manifest.resolve!.tv, {
            media: "tv",
            id: 1,
            season: 1,
            episode: 1,
          })
        ).hostname;
        const host = new URL(url).hostname;
        return host === movieHost || host === tvHost;
      } catch {
        return false;
      }
    },
  };
}
