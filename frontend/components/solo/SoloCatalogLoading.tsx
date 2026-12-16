"use client";

import { AppLogo } from "@/components/AppLogo";

/** Full-bleed branded loader after profile pick / catalog fetch. */
export function SoloCatalogLoading({
  label = "Loading catalog",
}: {
  label?: string;
}) {
  return (
    <div className="solo-catalog-loading" role="status" aria-live="polite">
      <div className="solo-catalog-loading-ambient" aria-hidden />
      <div className="solo-catalog-loading-core">
        <div className="solo-catalog-loading-mark" aria-hidden>
          <span className="solo-catalog-loading-ring solo-catalog-loading-ring-a" />
          <span className="solo-catalog-loading-ring solo-catalog-loading-ring-b" />
          <span className="solo-catalog-loading-glow" />
          <AppLogo
            variant="full"
            size={52}
            className="solo-catalog-loading-logo"
          />
        </div>
        <p className="solo-catalog-loading-label">
          {label}
          <span className="solo-catalog-loading-dots" aria-hidden>
            <span />
            <span />
            <span />
          </span>
        </p>
      </div>
      <div className="solo-catalog-loading-rail" aria-hidden>
        {Array.from({ length: 6 }, (_, i) => (
          <div
            key={i}
            className="solo-catalog-loading-card"
            style={{ animationDelay: `${i * 0.12}s` }}
          />
        ))}
      </div>
    </div>
  );
}
