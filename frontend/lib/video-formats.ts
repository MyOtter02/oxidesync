/**
 * Broad video format support for the file picker.
 * Playback depends on browser codec support — no transcoding is performed.
 */
export const VIDEO_MIME_TYPES = [
  "video/*",
  "video/mp4",
  "video/webm",
  "video/ogg",
  "video/quicktime",
  "video/x-msvideo",
  "video/x-ms-wmv",
  "video/x-matroska",
  "video/x-flv",
  "video/mp2t",
  "video/3gpp",
  "video/3gpp2",
  "video/x-ms-asf",
  "video/mpeg",
] as const;

export const VIDEO_EXTENSIONS = [
  ".mp4",
  ".m4v",
  ".mov",
  ".qt",
  ".webm",
  ".mkv",
  ".avi",
  ".wmv",
  ".flv",
  ".ogv",
  ".ogg",
  ".mpeg",
  ".mpg",
  ".mpe",
  ".mp2",
  ".mpv",
  ".ts",
  ".m2ts",
  ".mts",
  ".3gp",
  ".3g2",
  ".asf",
  ".f4v",
  ".vob",
  ".divx",
  ".rm",
  ".rmvb",
] as const;

/** Value for `<input accept="...">` — MIME types + explicit extensions. */
export const VIDEO_ACCEPT = [...VIDEO_MIME_TYPES, ...VIDEO_EXTENSIONS].join(",");
