"use client";

interface SyncIndicatorProps {
  status: "synced" | "drifting" | "correcting";
  playing: boolean;
}

const STATUS_CONFIG = {
  synced: { label: "Synced", color: "bg-green-500" },
  drifting: { label: "Drift detected", color: "bg-yellow-500" },
  correcting: { label: "Correcting...", color: "bg-orange-500" },
} as const;

export function SyncIndicator({ status, playing }: SyncIndicatorProps) {
  const config = STATUS_CONFIG[status];

  return (
    <div className="flex items-center gap-3 border border-accent/25 bg-surface-raised px-4 py-3">
      <span className={`h-2.5 w-2.5 rounded-full ${config.color}`} />
      <div>
        <p className="text-sm font-medium text-gray-200">{config.label}</p>
        <p className="text-xs text-gray-500">
          {playing ? "Playing" : "Paused"}
        </p>
      </div>
    </div>
  );
}
