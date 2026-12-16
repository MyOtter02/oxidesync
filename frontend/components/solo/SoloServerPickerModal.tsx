"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";

import {
  formatActivePluginServerLabel,
  listActivePluginServers,
} from "@/lib/plugins";

type SoloServerPickerModalProps = {
  open: boolean;
  value: string | null;
  title?: string;
  pluginId?: string | null;
  onClose: () => void;
  onSelect: (server: string | null) => void;
  /** Optional override; defaults to active (or pluginId) list. */
  choices?: Array<string | null>;
  /**
   * `sheet` = over the video, above the bottom bar (player).
   * `center` = full-viewport modal (TV cast bar, etc.).
   */
  placement?: "sheet" | "center";
};

/** Modal list to pick a stream server / audio option (no rotate-on-click). */
export function SoloServerPickerModal({
  open,
  value,
  title = "Server",
  pluginId = null,
  onClose,
  onSelect,
  choices,
  placement = "center",
}: SoloServerPickerModalProps) {
  const titleId = useId();
  const listRef = useRef<HTMLDivElement | null>(null);
  const [surface, setSurface] = useState<Element | null>(null);
  const options =
    choices && choices.length
      ? choices
      : listActivePluginServers(pluginId);
  const sheet = placement === "sheet";

  useEffect(() => {
    if (!open || !sheet) {
      setSurface(null);
      return;
    }
    setSurface(
      document.querySelector("[data-oxide-player-surface]") ??
        document.querySelector(".solo-watch-stage-player")
    );
  }, [open, sheet]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    const active = listRef.current?.querySelector<HTMLElement>(
      '[aria-checked="true"], button'
    );
    active?.focus();
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open || !options.length) return null;

  const node = (
    <div
      className={
        sheet
          ? "solo-server-picker-backdrop is-sheet"
          : "solo-server-picker-backdrop"
      }
      data-oxide-server-picker=""
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div
        className={
          sheet ? "solo-server-picker is-sheet" : "solo-server-picker"
        }
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <header className="solo-server-picker-head">
          <h2 id={titleId} className="solo-server-picker-title">
            {title}
          </h2>
          <button
            type="button"
            className="solo-server-picker-close"
            aria-label="Close"
            onClick={onClose}
          >
            ✕
          </button>
        </header>
        <div
          ref={listRef}
          className="solo-server-picker-list"
          role="listbox"
          aria-label={title}
        >
          {options.map((server) => {
            const selected =
              server === value ||
              (server == null && (value == null || value === ""));
            const key = server ?? "__auto__";
            return (
              <button
                key={key}
                type="button"
                role="option"
                aria-selected={selected}
                aria-checked={selected}
                className={`solo-server-picker-item${
                  selected ? " is-active" : ""
                }`}
                onClick={() => {
                  onSelect(server);
                  onClose();
                }}
              >
                <span>{formatActivePluginServerLabel(server, pluginId)}</span>
                {selected ? (
                  <span className="solo-server-picker-check" aria-hidden>
                    ✓
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );

  if (sheet) {
    if (!surface || typeof document === "undefined") return null;
    return createPortal(node, surface);
  }

  return node;
}
