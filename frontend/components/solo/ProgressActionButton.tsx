"use client";

import { useEffect, useRef, type ReactNode } from "react";

export type ProgressActionMode = "idle" | "password" | "running";

type ProgressActionButtonProps = {
  mode?: ProgressActionMode;
  /** 0–100 visual fill while running */
  progress: number;
  elapsedSec: number;
  label: string;
  runningLabel: string;
  onClick: () => void;
  /** Block clicks while another action runs. */
  blocked?: boolean;
  className?: string;
  /** Optional leading icon for the idle label. */
  icon?: ReactNode;
  /** Password prompt (after Install click). */
  password?: string;
  onPasswordChange?: (value: string) => void;
  onPasswordSubmit?: () => void;
  onPasswordCancel?: () => void;
  passwordLabel?: string;
  passwordPlaceholder?: string;
};

/** Primary action button with theme progress fill, or morphs into a password prompt. */
export function ProgressActionButton({
  mode = "idle",
  progress,
  elapsedSec,
  label,
  runningLabel,
  onClick,
  blocked = false,
  className = "",
  icon,
  password = "",
  onPasswordChange,
  onPasswordSubmit,
  onPasswordCancel,
  passwordLabel = "Mac password needed to install",
  passwordPlaceholder = "Mac login password",
}: ProgressActionButtonProps) {
  const pct = Math.max(0, Math.min(100, progress));
  const running = mode === "running";
  const prompting = mode === "password";
  const clickable = mode === "idle" && !blocked;
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!prompting) return;
    const t = window.setTimeout(() => inputRef.current?.focus(), 220);
    return () => window.clearTimeout(t);
  }, [prompting]);

  if (prompting) {
    return (
      <div
        className={`solo-progress-btn is-password ${className}`}
        role="group"
        aria-label={passwordLabel}
      >
        <div className="solo-progress-btn-prompt">
          <div className="solo-progress-btn-prompt-row">
            <input
              ref={inputRef}
              className="solo-progress-btn-password"
              type="password"
              autoComplete="current-password"
              placeholder={passwordPlaceholder || passwordLabel}
              aria-label={passwordLabel}
              value={password}
              onChange={(e) => onPasswordChange?.(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  onPasswordSubmit?.();
                }
                if (e.key === "Escape") {
                  e.preventDefault();
                  onPasswordCancel?.();
                }
              }}
            />
            <button
              type="button"
              className="solo-progress-btn-continue"
              disabled={!password.trim()}
              onClick={() => onPasswordSubmit?.()}
            >
              Continue
            </button>
            {onPasswordCancel ? (
              <button
                type="button"
                className="solo-progress-btn-cancel"
                onClick={() => onPasswordCancel()}
              >
                Cancel
              </button>
            ) : null}
          </div>
        </div>
      </div>
    );
  }

  return (
    <button
      type="button"
      className={`solo-progress-btn ${running ? "is-running" : ""} ${className}`}
      disabled={!clickable}
      aria-busy={running}
      onClick={() => {
        if (clickable) onClick();
      }}
    >
      <span
        className="solo-progress-btn-fill"
        style={{ width: running ? `${pct}%` : "0%" }}
        aria-hidden
      />
      <span className="solo-progress-btn-shimmer" aria-hidden />
      <span className="solo-progress-btn-label">
        {!running && icon ? (
          <span className="solo-progress-btn-icon" aria-hidden>
            {icon}
          </span>
        ) : null}
        {running
          ? `${runningLabel} · ${elapsedSec}s · ${Math.round(pct)}%`
          : label}
      </span>
    </button>
  );
}
