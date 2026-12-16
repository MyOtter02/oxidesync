/**
 * Theater / rip release tags (CAM, TS, …) parsed from provider source labels.
 * Same convention as classic stream sites: warn when the print is a handheld cam.
 */

export type ReleaseTagId =
  | "CAM"
  | "HDCAM"
  | "TS"
  | "HDTS"
  | "TC"
  | "SCR"
  | "WEBRip"
  | "WEB-DL"
  | "BluRay"
  | "DVDRip";

export type ReleaseTag = {
  id: ReleaseTagId;
  /** Short chip label */
  label: string;
  /** True for theater handheld / projection rips with weak quality. */
  warn: boolean;
  title: string;
};

const TAGS: Array<{
  id: ReleaseTagId;
  /** Word-ish match inside source / filename strings */
  re: RegExp;
  warn: boolean;
  title: string;
}> = [
  {
    id: "HDCAM",
    re: /\bhd[\s._-]?cam(?:rip)?\b/i,
    warn: true,
    title: "Theater recording on an HD camera (handheld / audience audio)",
  },
  {
    id: "CAM",
    re: /\bcam(?:rip)?\b/i,
    warn: true,
    title: "Theater recording from a handheld camera",
  },
  {
    id: "HDTS",
    re: /\bhd[\s._-]?ts\b/i,
    warn: true,
    title: "Theater telesync (external audio, often still a camera shot)",
  },
  {
    id: "TS",
    re: /\b(?:tele[\s._-]?sync|hdtele[\s._-]?sync|ts)\b/i,
    warn: true,
    title: "Theater telesync recording",
  },
  {
    id: "TC",
    re: /\b(?:telecine|hd[\s._-]?tc|tc)\b/i,
    warn: true,
    title: "Telecine transfer from film",
  },
  {
    id: "SCR",
    re: /\b(?:screener|dvd[\s._-]?scr|bd[\s._-]?scr|scr)\b/i,
    warn: true,
    title: "Screener copy (often watermarked)",
  },
  {
    id: "WEB-DL",
    re: /\bweb[\s._-]?dl\b/i,
    warn: false,
    title: "Direct web download rip",
  },
  {
    id: "WEBRip",
    re: /\bweb[\s._-]?(?:rip|cap)\b/i,
    warn: false,
    title: "Web capture / re-encode",
  },
  {
    id: "BluRay",
    re: /\b(?:blu[\s._-]?ray|bdrip|brrip|bdremux)\b/i,
    warn: false,
    title: "Blu-ray source",
  },
  {
    id: "DVDRip",
    re: /\bdvd(?:rip)?\b/i,
    warn: false,
    title: "DVD rip",
  },
];

/** Detect the strongest matching release tag in a free-form source string. */
export function detectReleaseTag(
  ...parts: Array<string | null | undefined>
): ReleaseTag | null {
  const text = parts.filter(Boolean).join(" ").trim();
  if (!text) return null;
  for (const tag of TAGS) {
    if (tag.re.test(text)) {
      return {
        id: tag.id,
        label: tag.id,
        warn: tag.warn,
        title: tag.title,
      };
    }
  }
  return null;
}

/** Prefer warning tags (CAM / TS) when multiple fragments are available. */
export function detectReleaseTagPreferWarn(
  ...parts: Array<string | null | undefined>
): ReleaseTag | null {
  const found = detectReleaseTag(...parts);
  if (found?.warn) return found;
  return found;
}
