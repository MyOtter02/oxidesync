/**
 * Shared progress + control protocol for declarative embed plugins.
 * Host ↔ iframe postMessage (best-effort across providers).
 */

export type EmbedProgressSnapshot = {
  currentTime: number;
  duration: number;
  playing?: boolean;
};

export type EmbedControlAction =
  | { action: "play" }
  | { action: "pause" }
  | { action: "seek"; time: number }
  | { action: "skip"; delta: number };

function asFiniteNumber(value: unknown): number | null {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function pickTime(data: Record<string, unknown>): number | null {
  const candidates = [
    data.currentTime,
    data.current_time,
    data.time,
    data.t,
    data.position,
    data.seconds,
    data.payload &&
    typeof data.payload === "object" &&
    data.payload !== null
      ? (data.payload as Record<string, unknown>).currentTime
      : undefined,
    data.payload &&
    typeof data.payload === "object" &&
    data.payload !== null
      ? (data.payload as Record<string, unknown>).time
      : undefined,
  ];
  for (const c of candidates) {
    const n = asFiniteNumber(c);
    if (n != null && n >= 0) return n;
  }
  return null;
}

function pickDuration(data: Record<string, unknown>): number | null {
  const candidates = [
    data.duration,
    data.durationSeconds,
    data.duration_seconds,
    data.total,
    data.length,
    data.payload &&
    typeof data.payload === "object" &&
    data.payload !== null
      ? (data.payload as Record<string, unknown>).duration
      : undefined,
  ];
  for (const c of candidates) {
    const n = asFiniteNumber(c);
    if (n != null && n > 0) return n;
  }
  return null;
}

function pickPlaying(data: Record<string, unknown>): boolean | undefined {
  if (typeof data.playing === "boolean") return data.playing;
  if (typeof data.paused === "boolean") return !data.paused;
  const state =
    typeof data.state === "string"
      ? data.state
      : data.payload &&
          typeof data.payload === "object" &&
          data.payload !== null &&
          typeof (data.payload as Record<string, unknown>).state === "string"
        ? String((data.payload as Record<string, unknown>).state)
        : "";
  if (/playing|play/i.test(state)) return true;
  if (/paus|stopp?ed|ended/i.test(state)) return false;
  return undefined;
}

/** Parse inbound embed → host progress events. */
export function parseEmbedProgressMessage(
  raw: unknown
): EmbedProgressSnapshot | null {
  let data: unknown = raw;
  if (typeof data === "string") {
    try {
      data = JSON.parse(data);
    } catch {
      return null;
    }
  }
  if (!data || typeof data !== "object") return null;
  const obj = data as Record<string, unknown>;

  const kind = String(
    obj.type || obj.event || obj.command || obj.action || obj.name || ""
  ).toLowerCase();

  const looksLikeProgress =
    kind.includes("timeupdate") ||
    kind.includes("progress") ||
    kind === "time" ||
    kind === "oxidesync:progress" ||
    kind === "stream:progress" ||
    kind === "video_control" ||
    kind === "playerstatus" ||
    kind === "player_status" ||
    obj.currentTime != null ||
    obj.current_time != null ||
    (obj.time != null && obj.duration != null);

  if (!looksLikeProgress && pickTime(obj) == null) return null;

  const currentTime = pickTime(obj);
  const duration = pickDuration(obj);
  if (currentTime == null && duration == null) return null;

  return {
    currentTime: currentTime ?? 0,
    duration: duration ?? 0,
    playing: pickPlaying(obj),
  };
}

/** Parse inbound embed → host control requests (forward / back / skip / seek). */
export function parseEmbedControlMessage(
  raw: unknown
): EmbedControlAction | null {
  let data: unknown = raw;
  if (typeof data === "string") {
    try {
      data = JSON.parse(data);
    } catch {
      return null;
    }
  }
  if (!data || typeof data !== "object") return null;
  const obj = data as Record<string, unknown>;

  const type = String(obj.type || obj.event || "").toLowerCase();
  const isControlEnvelope =
    type === "oxidesync:control" ||
    type === "oxidesync:command" ||
    type === "stream:control" ||
    type === "stream:command" ||
    type === "video_control";

  const action = String(
    obj.action || obj.command || obj.cmd || obj.method || ""
  ).toLowerCase();

  if (!action && !isControlEnvelope) return null;

  if (action === "play" || action === "playvideo") return { action: "play" };
  if (action === "pause" || action === "pausevideo") return { action: "pause" };

  if (action === "seek" || action === "seekto") {
    const time =
      asFiniteNumber(obj.time) ??
      asFiniteNumber(obj.value) ??
      asFiniteNumber(Array.isArray(obj.args) ? obj.args[0] : undefined) ??
      asFiniteNumber(obj.data);
    if (time == null || time < 0) return null;
    return { action: "seek", time };
  }

  if (action === "skip" || action === "seekby" || action === "seekrelative") {
    const delta =
      asFiniteNumber(obj.delta) ??
      asFiniteNumber(obj.offset) ??
      asFiniteNumber(obj.value) ??
      asFiniteNumber(Array.isArray(obj.args) ? obj.args[0] : undefined);
    if (delta == null || delta === 0) return null;
    return { action: "skip", delta };
  }

  if (action === "forward" || action === "seekforward") {
    const delta = asFiniteNumber(obj.delta) ?? asFiniteNumber(obj.value) ?? 10;
    return { action: "skip", delta: Math.abs(delta) };
  }
  if (action === "back" || action === "backward" || action === "seekback") {
    const delta = asFiniteNumber(obj.delta) ?? asFiniteNumber(obj.value) ?? 10;
    return { action: "skip", delta: -Math.abs(delta) };
  }

  return null;
}

/** Outbound host → embed control payloads (shotgun for common providers). */
export function buildEmbedControlPayloads(
  command: "play" | "pause" | "seek" | "skip",
  arg?: number
): unknown[] {
  if (command === "skip") {
    const delta = typeof arg === "number" ? arg : 0;
    const timeHint = undefined;
    return [
      { type: "oxidesync:command", command: "skip", delta },
      { type: "oxidesync:control", action: "skip", delta },
      { type: "stream:command", command: "skip", args: [delta] },
      { type: "video_control", action: "skip", delta },
      { type: "video_control", action: "seekBy", delta },
      { method: "skip", value: delta },
      { name: "skip", data: delta },
      { target: "cinextream", cmd: "seek", ...(timeHint != null ? { time: timeHint } : {}) },
    ];
  }

  if (command === "seek") {
    const time = typeof arg === "number" ? arg : 0;
    return [
      { type: "oxidesync:command", command: "seek", time },
      { type: "oxidesync:control", action: "seek", time },
      { type: "stream:command", command: "seek", args: [time] },
      { type: "video_control", action: "seek", time },
      { method: "seek", value: time },
      {
        event: "command",
        func: "seekTo",
        args: [time],
      },
      { name: "seek", data: time },
      { target: "cinextream", cmd: "seek", time, playing: true },
    ];
  }

  return [
    { type: "oxidesync:command", command },
    { type: "oxidesync:control", action: command },
    { type: "stream:command", command, args: [] },
    { type: "video_control", action: command },
    { method: command },
    {
      event: "command",
      func: `${command}Video`,
      args: [],
    },
    { name: command },
    { target: "cinextream", cmd: command },
    command,
  ];
}
