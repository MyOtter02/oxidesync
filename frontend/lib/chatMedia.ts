const GIF_HOSTS = ["giphy.com", "media.giphy.com", "tenor.com", "media.tenor.com"];

export function isGifMessage(text: string): boolean {
  const trimmed = text.trim();
  if (!/^https?:\/\//i.test(trimmed)) return false;

  try {
    const url = new URL(trimmed);
    const host = url.hostname.replace(/^www\./i, "").toLowerCase();

    if (/\.gif($|[?#])/i.test(url.pathname)) return true;
    if (host.includes("giphy.com") && url.pathname.includes("/media/")) return true;
    if (GIF_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))) return true;

    return false;
  } catch {
    return false;
  }
}
