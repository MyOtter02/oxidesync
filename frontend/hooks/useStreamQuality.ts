"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import type { QualityOption } from "@/hooks/useHlsQuality";
import type { VideoQualityOption } from "@/types";

function qualityListKey(qualities: VideoQualityOption[]): string {
  return qualities.map((q) => q.id).join("\u0000");
}

export function useStreamQuality(qualities: VideoQualityOption[]) {
  const [selectedId, setSelectedId] = useState("");
  const listKey = qualityListKey(qualities);

  useEffect(() => {
    setSelectedId((prev) => {
      if (qualities.some((q) => q.id === prev)) return prev;
      return qualities[0]?.id ?? "";
    });
  }, [listKey, qualities]);

  const selected = useMemo(
    () => qualities.find((q) => q.id === selectedId) ?? qualities[0] ?? null,
    [qualities, selectedId]
  );

  const options: QualityOption[] = useMemo(
    () => qualities.map((q, index) => ({ id: index, label: q.label })),
    [qualities]
  );

  const currentLevel = Math.max(
    0,
    qualities.findIndex((q) => q.id === selectedId)
  );

  const setQuality = useCallback(
    (index: number) => {
      const quality = qualities[index];
      if (quality) setSelectedId(quality.id);
    },
    [qualities]
  );

  return {
    streamUrl: selected?.url ?? null,
    isHls: selected?.is_hls ?? false,
    qualityId: selected?.id ?? null,
    options,
    currentLevel,
    setQuality,
    showPicker: qualities.length > 1,
  };
}
