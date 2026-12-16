/**
 * Desktop + TV privacy helpers for stream embeds.
 * When privacy egress is on, hide OxideSync page URLs from providers (no-referrer).
 */

const STORAGE_KEY = "oxidesync_privacy_egress_v1";

export type PrivacyEgressSnapshot = {
  privacy: boolean;
  proxy: string | null;
};

export type ReferrerPolicyValue =
  | "no-referrer"
  | "origin"
  | "strict-origin-when-cross-origin";

function readStored(): PrivacyEgressSnapshot {
  if (typeof window === "undefined") {
    return { privacy: false, proxy: null };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { privacy: false, proxy: null };
    const parsed = JSON.parse(raw) as Partial<PrivacyEgressSnapshot>;
    return {
      privacy: Boolean(parsed.privacy),
      proxy:
        typeof parsed.proxy === "string" && parsed.proxy.trim()
          ? parsed.proxy.trim()
          : null,
    };
  } catch {
    return { privacy: false, proxy: null };
  }
}

/** Persist after Settings save so desktop players see it without polling. */
export function rememberPrivacyEgress(snapshot: PrivacyEgressSnapshot): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        privacy: Boolean(snapshot.privacy),
        proxy: snapshot.proxy || null,
      })
    );
    window.dispatchEvent(
      new CustomEvent("oxidesync-privacy-egress", { detail: snapshot })
    );
  } catch {
    /* ignore quota */
  }
}

export function getPrivacyEgressSnapshot(): PrivacyEgressSnapshot {
  return readStored();
}

export function isPrivacyEgressEnabled(): boolean {
  return readStored().privacy;
}

/**
 * Referrer policy for stream iframes.
 * Privacy on → never send OxideSync watch URL / origin to the provider.
 * strm keeps `origin` only when privacy is off (CDN quirks); media inside
 * the embed still uses the provider origin either way.
 */
export function streamEmbedReferrerPolicy(
  embedUrl?: string | null
): ReferrerPolicyValue {
  if (isPrivacyEgressEnabled()) return "no-referrer";
  if (embedUrl && /strm\.cx/i.test(embedUrl)) return "origin";
  return "no-referrer";
}
