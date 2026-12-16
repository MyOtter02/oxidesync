"use client";

import { useCallback, useEffect, useState } from "react";

import {
  runStreamDiagnostics,
  type DiagReport,
  type DiagResult,
  type DiagStatus,
} from "@/lib/streamDiagnostics";

function statusLabel(s: DiagStatus) {
  switch (s) {
    case "pass":
      return "Pass";
    case "warn":
      return "Warn";
    case "fail":
      return "Fail";
    case "running":
      return "…";
    default:
      return "Skip";
  }
}

interface SoloStreamInfoProps {
  open: boolean;
  onClose: () => void;
}

export function SoloStreamInfo({ open, onClose }: SoloStreamInfoProps) {
  const [running, setRunning] = useState(false);
  const [live, setLive] = useState<DiagResult[]>([]);
  const [report, setReport] = useState<DiagReport | null>(null);

  const run = useCallback(async () => {
    setRunning(true);
    setReport(null);
    setLive([]);
    try {
      const next = await runStreamDiagnostics((partial) => setLive(partial));
      setReport(next);
      setLive(next.results);
    } finally {
      setRunning(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    void run();
  }, [open, run]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const rows = report?.results ?? live;
  const grade = report?.grade;

  return (
    <div
      className="solo-diag-overlay"
      role="dialog"
      aria-modal
      aria-label="Stream diagnostics"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="solo-diag-panel">
        <header className="solo-diag-head">
          <div>
            <p className="solo-diag-eyebrow">Desktop · TV stream health</p>
            <h2>Stream info & tests</h2>
          </div>
          <button type="button" className="solo-diag-close" onClick={onClose}>
            Close
          </button>
        </header>

        <p className="solo-diag-lede">
          Checks the Mac backend, TV proxy on :3005, LAN sync, and a sample HLS
          download. Use this when the TV buffers or stops every few seconds.
        </p>

        {report && (
          <div className={`solo-diag-summary is-${grade}`}>
            <strong>
              {grade === "good"
                ? "Good"
                : grade === "ok"
                  ? "OK / fragile"
                  : "Poor"}
            </strong>
            <span>{report.summary}</span>
          </div>
        )}

        <ul className="solo-diag-list">
          {rows.map((row) => (
            <li key={row.id} className={`solo-diag-item is-${row.status}`}>
              <div className="solo-diag-item-top">
                <span className="solo-diag-badge">{statusLabel(row.status)}</span>
                <span className="solo-diag-label">{row.label}</span>
                {typeof row.mbps === "number" && (
                  <span className="solo-diag-metric">{row.mbps} Mbps</span>
                )}
                {typeof row.ms === "number" && row.mbps == null && (
                  <span className="solo-diag-metric">{row.ms} ms</span>
                )}
              </div>
              <p className="solo-diag-detail">{row.detail}</p>
            </li>
          ))}
          {rows.length === 0 && running && (
            <li className="solo-diag-item is-running">
              <p className="solo-diag-detail">Starting tests…</p>
            </li>
          )}
        </ul>

        <div className="solo-diag-tips">
          <h3>If TV stutters</h3>
          <ul>
            <li>Keep the Mac awake on the same Wi‑Fi (or Ethernet).</li>
            <li>Aim for ~8+ Mbps on the segment test for smooth HD.</li>
            <li>Restart the TV proxy from LG TV setup if resolve fails.</li>
            <li>Close heavy downloads/uploads on the Mac while watching.</li>
          </ul>
        </div>

        <div className="solo-diag-actions">
          <button
            type="button"
            className="solo-btn-secondary"
            onClick={onClose}
          >
            Done
          </button>
          <button
            type="button"
            className="solo-btn-primary"
            disabled={running}
            onClick={() => void run()}
          >
            {running ? "Running…" : "Run tests again"}
          </button>
        </div>
      </div>
    </div>
  );
}
