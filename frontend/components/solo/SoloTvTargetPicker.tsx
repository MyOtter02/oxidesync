"use client";

import { useEffect, useId, useState } from "react";
import { createPortal } from "react-dom";

import { getPreferredTvId, type HomeTv } from "@/lib/homeTvs";

type SoloTvTargetPickerProps = {
  open: boolean;
  devices: HomeTv[];
  title?: string;
  onClose: () => void;
  onSelect: (deviceId: string) => void;
};

/** Pick which home TV should receive the title when several are paired. */
export function SoloTvTargetPicker({
  open,
  devices,
  title = "Send to which TV?",
  onClose,
  onSelect,
}: SoloTvTargetPickerProps) {
  const titleId = useId();
  const preferredId = getPreferredTvId();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open || devices.length === 0 || !mounted) return null;

  // Portal to body so fixed positioning isn’t trapped by the player
  // transport bar (transform / overflow) and clipped under the video.
  return createPortal(
    <div
      className="solo-tv-target-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="solo-tv-target-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <header className="solo-tv-target-head">
          <div>
            <p className="solo-tv-target-eyebrow">Home TVs · shared by all profiles</p>
            <h3 id={titleId} className="solo-tv-target-title">
              {title}
            </h3>
          </div>
          <button
            type="button"
            className="solo-cast-modal-close"
            aria-label="Close"
            onClick={onClose}
          >
            ✕
          </button>
        </header>
        <ul className="solo-tv-target-list">
          {devices.map((tv) => {
            const isPreferred = preferredId === tv.id;
            return (
              <li key={tv.id}>
                <button
                  type="button"
                  className={`solo-tv-target-row${tv.online ? "" : " is-offline"}${
                    isPreferred ? " is-preferred" : ""
                  }`}
                  disabled={!tv.online}
                  title={
                    tv.online
                      ? `Send to ${tv.label}`
                      : `${tv.label} is offline`
                  }
                  onClick={() => {
                    if (!tv.online) return;
                    onSelect(tv.id);
                  }}
                >
                  <span className="solo-tv-target-mark" aria-hidden>
                    TV
                  </span>
                  <span className="solo-tv-target-copy">
                    <span className="solo-tv-target-name">
                      {tv.label}
                      {isPreferred ? (
                        <span className="solo-tv-target-badge">My TV</span>
                      ) : null}
                    </span>
                    <span className="solo-tv-target-meta">
                      {tv.online ? "Online" : "Offline"}
                      {tv.ip ? ` · ${tv.ip}` : ""}
                    </span>
                  </span>
                  <span className="solo-tv-target-cta">
                    {tv.online ? "Send →" : "Offline"}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>,
    document.body
  );
}
