export type PlayerLayoutMode = "default" | "fullwidth";

export type LayoutToggleMode = "fullwidth";

export function toggleLayoutMode(
  current: PlayerLayoutMode,
  target: LayoutToggleMode
): PlayerLayoutMode {
  return current === target ? "default" : target;
}
