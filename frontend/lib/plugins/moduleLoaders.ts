/**
 * Static import paths for shipped plugin modules (community or core).
 * Bundlers (webpack / Next static export) cannot discover variable-only imports,
 * so each registry plugin with a `module/` folder needs one entry here.
 *
 * Keep in sync with `plugins/registry.json` module plugins.
 * Add a loader when you paste a community module into plugins/catalog/<id>/.
 */
import type { StreamPlugin, StreamPluginManifest } from "./types";

type LoadedModule = {
  plugin: StreamPlugin;
  manifest: StreamPluginManifest;
};

export const BUNDLED_MODULE_LOADERS: Record<
  string,
  () => Promise<LoadedModule>
> = {};
