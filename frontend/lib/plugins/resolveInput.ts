import { getActiveStreamPlugin } from "./host";
import { canUsePartyShareSurface } from "./surfaces";
import type { PlaySource } from "./types";

/**
 * Optional stream-embed parse for party paste/resolve.
 * Returns null when no active party-share plugin handles the input.
 * Never surfaces plugin marketing — callers just fall through.
 */
export async function tryParseActiveStreamInput(
  input: string
): Promise<PlaySource | null> {
  if (!canUsePartyShareSurface()) return null;
  const plugin = getActiveStreamPlugin();
  if (!plugin?.parseInput) return null;
  return plugin.parseInput(input);
}
