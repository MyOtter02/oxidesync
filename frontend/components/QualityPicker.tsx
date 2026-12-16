"use client";

import type { QualityOption } from "@/hooks/useHlsQuality";

interface QualityPickerProps {
  options: QualityOption[];
  value: number;
  onChange?: (level: number) => void;
  onActivity?: () => void;
  loading?: boolean;
}

export function QualityPicker({
  options,
  value,
  onChange,
  onActivity,
  loading = false,
}: QualityPickerProps) {
  const current = options.find((option) => option.id === value) ?? options[0];
  const label = loading ? "..." : (current?.label ?? "HD");
  const disabled = loading || !onChange;

  return (
    <label className="relative inline-flex h-10 shrink-0 items-center">
      <span className="sr-only">Video quality</span>
      <select
        value={disabled ? "" : value}
        disabled={disabled}
        onChange={(e) => {
          if (!onChange) return;
          onChange(Number(e.target.value));
          onActivity?.();
        }}
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
        onMouseEnter={(e) => e.stopPropagation()}
        onFocus={(e) => e.stopPropagation()}
        aria-label={`Quality: ${label}`}
        className="h-10 min-w-[4.5rem] cursor-pointer appearance-none rounded-full border border-white/15 bg-white/15 px-3 pr-7 text-xs font-semibold text-white outline-none transition-colors hover:bg-white/25 focus:ring-2 focus:ring-accent disabled:cursor-wait disabled:opacity-70"
      >
        {disabled ? (
          <option value="" className="bg-gray-900 text-white">
            {label}
          </option>
        ) : (
          options.map((option) => (
            <option key={option.id} value={option.id} className="bg-gray-900 text-white">
              {option.label}
            </option>
          ))
        )}
      </select>
      <span
        className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] text-white/60"
        aria-hidden
      >
        ▼
      </span>
    </label>
  );
}
