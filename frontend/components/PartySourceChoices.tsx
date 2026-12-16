"use client";

import type { ReactNode } from "react";

function CatalogGlyph() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" className="h-6 w-6" aria-hidden>
      <rect x="3" y="4" width="7" height="10" rx="1.2" />
      <rect x="14" y="4" width="7" height="10" rx="1.2" />
      <path strokeLinecap="round" d="M3 18h18M6 21h12" />
    </svg>
  );
}

function LinkGlyph() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" className="h-6 w-6" aria-hidden>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M10 14a4 4 0 0 1 0-5.7l1.4-1.4a4 4 0 1 1 5.7 5.7l-.8.8"
      />
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M14 10a4 4 0 0 1 0 5.7l-1.4 1.4a4 4 0 1 1-5.7-5.7l.8-.8"
      />
    </svg>
  );
}

function UploadGlyph() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" className="h-6 w-6" aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 16V5m0 0L8 9m4-4 4 4" />
      <path strokeLinecap="round" d="M4 19h16" />
    </svg>
  );
}

interface ChoiceCardProps {
  title: string;
  hint: string;
  icon: ReactNode;
  onClick: () => void;
  wide?: boolean;
  tone?: "catalog" | "link" | "upload";
}

function ChoiceCard({
  title,
  hint,
  icon,
  onClick,
  wide = false,
  tone = "catalog",
}: ChoiceCardProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`party-source-card party-source-card-${tone}${wide ? " is-wide" : ""}`}
    >
      <span className="party-source-card-glow" aria-hidden />
      <span className="party-source-card-icon">{icon}</span>
      <span className="party-source-card-copy">
        <span className="party-source-card-title">{title}</span>
        <span className="party-source-card-hint">{hint}</span>
      </span>
      <span className="party-source-card-arrow" aria-hidden>
        →
      </span>
    </button>
  );
}

interface PartySourceChoicesProps {
  onCatalog?: () => void;
  onPasteLink?: () => void;
  onUpload?: () => void;
  showUpload?: boolean;
}

/** Cyber-styled dual choice: catalog vs paste link (optional upload). */
export function PartySourceChoices({
  onCatalog,
  onPasteLink,
  onUpload,
  showUpload = false,
}: PartySourceChoicesProps) {
  const dual = Boolean(onCatalog && onPasteLink);

  return (
    <div className="party-source-choices-host">
      <div
        className={`party-source-choices${dual ? " is-dual" : ""}${
          showUpload && onUpload ? " has-upload" : ""
        }`}
      >
        {onCatalog && (
          <ChoiceCard
            tone="catalog"
            title="Catalog"
            hint="Browse movies & series"
            icon={<CatalogGlyph />}
            onClick={onCatalog}
            wide={!onPasteLink}
          />
        )}
        {onPasteLink && (
          <ChoiceCard
            tone="link"
            title="Paste link"
            hint="URL from YouTube, etc."
            icon={<LinkGlyph />}
            onClick={onPasteLink}
            wide={!onCatalog}
          />
        )}
        {showUpload && onUpload && (
          <ChoiceCard
            tone="upload"
            title="Upload file"
            hint="From this device"
            icon={<UploadGlyph />}
            onClick={onUpload}
            wide
          />
        )}
      </div>
    </div>
  );
}
