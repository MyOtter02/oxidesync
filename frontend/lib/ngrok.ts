export const NGROK_SKIP_PARAM = "ngrok-skip-browser-warning";
export const NGROK_SKIP_VALUE = "1";

export function isNgrokHost(hostname: string): boolean {
  return hostname.includes("ngrok");
}

export function withNgrokSkip(url: string): string {
  try {
    const parsed = new URL(url);
    parsed.searchParams.set(NGROK_SKIP_PARAM, NGROK_SKIP_VALUE);
    return parsed.toString();
  } catch {
    const separator = url.includes("?") ? "&" : "?";
    return `${url}${separator}${NGROK_SKIP_PARAM}=${NGROK_SKIP_VALUE}`;
  }
}

export function ngrokSkipHeaders(): Record<string, string> {
  if (typeof window === "undefined") return {};
  if (!isNgrokHost(window.location.hostname)) return {};
  return { [NGROK_SKIP_PARAM]: NGROK_SKIP_VALUE };
}

/** Safari/webOS often surface dead backends as the opaque "Load failed". */
export function friendlyNetworkError(err: unknown, fallback?: string): Error {
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === "string"
        ? err
        : "";
  const low = raw.toLowerCase();
  if (
    !raw ||
    low === "load failed" ||
    low === "failed to fetch" ||
    low.includes("networkerror") ||
    low.includes("network request failed")
  ) {
    return new Error(
      fallback ||
        "Could not reach Oxidesync on this computer (backend offline). Restart the app, then try again."
    );
  }
  return err instanceof Error ? err : new Error(raw || fallback || "Request failed");
}

export function apiFetch(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> {
  const headers = new Headers(init?.headers);
  for (const [key, value] of Object.entries(ngrokSkipHeaders())) {
    headers.set(key, value);
  }
  return fetch(input, { ...init, headers }).catch((err) => {
    throw friendlyNetworkError(err);
  });
}
