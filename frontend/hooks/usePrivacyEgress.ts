"use client";

import { useEffect, useState } from "react";

import {
  getPrivacyEgressSnapshot,
  rememberPrivacyEgress,
  type PrivacyEgressSnapshot,
} from "@/lib/privacyEmbed";
import { fetchTvProxyStatus } from "@/lib/tvProxy";

/** Live privacy egress flag for desktop stream players / watch chrome. */
export function usePrivacyEgress(): PrivacyEgressSnapshot {
  const [snap, setSnap] = useState<PrivacyEgressSnapshot>(() =>
    getPrivacyEgressSnapshot()
  );

  useEffect(() => {
    const syncFromEvent = (e: Event) => {
      const detail = (e as CustomEvent<PrivacyEgressSnapshot>).detail;
      if (detail) setSnap(detail);
      else setSnap(getPrivacyEgressSnapshot());
    };
    window.addEventListener("oxidesync-privacy-egress", syncFromEvent);
    void fetchTvProxyStatus()
      .then((status) => {
        const next = {
          privacy: Boolean(status.privacy_egress),
          proxy: status.egress_proxy ?? null,
        };
        rememberPrivacyEgress(next);
        setSnap(next);
      })
      .catch(() => {
        setSnap(getPrivacyEgressSnapshot());
      });
    return () => {
      window.removeEventListener("oxidesync-privacy-egress", syncFromEvent);
    };
  }, []);

  return snap;
}
