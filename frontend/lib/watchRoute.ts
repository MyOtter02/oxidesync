/** Extract room UUID from /watch/:roomId paths (works with static export + SPA fallback). */
export function roomIdFromPathname(pathname: string): string {
  const match = pathname.match(/^\/watch\/([^/?#]+)/);
  return match?.[1] ?? "";
}

export function joinCodeFromLocation(
  search = typeof window !== "undefined" ? window.location.search : ""
): string {
  return (new URLSearchParams(search).get("code") ?? "").toUpperCase();
}

export function watchRouteFromLocation(): { roomId: string; code: string } {
  if (typeof window === "undefined") {
    return { roomId: "", code: "" };
  }
  return {
    roomId: roomIdFromPathname(window.location.pathname),
    code: joinCodeFromLocation(window.location.search),
  };
}
