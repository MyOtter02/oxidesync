"use client";

import { useEffect } from "react";

import { usePrivacyEgress } from "@/hooks/usePrivacyEgress";

/**
 * When privacy egress is on, stop the desktop watch document from sending
 * OxideSync page URLs as Referer to third parties / embeds.
 */
export function PrivacyReferrerGuard() {
  const { privacy } = usePrivacyEgress();

  useEffect(() => {
    if (!privacy) return;
    let meta = document.querySelector(
      'meta[name="referrer"]'
    ) as HTMLMetaElement | null;
    const created = !meta;
    const previous = meta?.content ?? "";
    if (!meta) {
      meta = document.createElement("meta");
      meta.name = "referrer";
      document.head.appendChild(meta);
    }
    meta.content = "no-referrer";
    return () => {
      if (!meta) return;
      if (created) meta.remove();
      else meta.content = previous;
    };
  }, [privacy]);

  return null;
}
