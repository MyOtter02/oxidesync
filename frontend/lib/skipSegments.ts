import type { SkipSegment, SkipSegmentKind, SkipSegments } from "@/lib/plugins";

export type ActiveSkipAction = {
  kind: SkipSegmentKind;
  label: string;
  seekTo: number;
};

function inSegmentRange(s: SkipSegment, t: number): boolean {
  // Show a little early (embeds report time sparsely), stay until segment end.
  if (t + 2.5 < s.startSec) return false;
  if (s.endSec == null) return true;
  return t < s.endSec - 0.15;
}

/**
 * True when an intro-skip plugin says end credits are on.
 * Use this to start “next episode” rather than guessing from duration %.
 */
export function isInCredits(
  segments: SkipSegments | null | undefined,
  currentSec: number
): boolean {
  if (!segments?.credits?.length) return false;
  if (!Number.isFinite(currentSec) || currentSec < 0) return false;
  return segments.credits.some((s) => inSegmentRange(s, currentSec));
}

/**
 * Pick Skip Intro / Skip Recap / Skip Credits for the current playhead.
 * Credits near the end = “item done”.
 */
export function activeSkipAction(
  segments: SkipSegments | null | undefined,
  currentSec: number,
  durationSec: number
): ActiveSkipAction | null {
  if (!segments || !Number.isFinite(currentSec) || currentSec < 0) return null;
  const t = currentSec;
  const dur = Number.isFinite(durationSec) && durationSec > 0 ? durationSec : 0;

  for (const s of segments.intro) {
    if (inSegmentRange(s, t) && s.endSec != null) {
      return { kind: "intro", label: "Skip Intro", seekTo: s.endSec };
    }
  }
  for (const s of segments.recap) {
    if (inSegmentRange(s, t) && s.endSec != null) {
      return { kind: "recap", label: "Skip Recap", seekTo: s.endSec };
    }
  }
  for (const s of segments.credits) {
    if (!inSegmentRange(s, t)) continue;
    const seekTo =
      s.endSec != null
        ? s.endSec
        : dur > 0
          ? Math.max(s.startSec, dur - 0.5)
          : s.startSec;
    return { kind: "credits", label: "Skip Credits", seekTo };
  }
  return null;
}
