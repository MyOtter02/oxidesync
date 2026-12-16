/**
 * Runtime loader for plugins/catalog/<id>/module.
 * Uses static loaders (moduleLoaders.ts) so desktop static export includes chunks.
 */
import { BUNDLED_MODULE_LOADERS } from "./moduleLoaders";
import type { StreamPlugin, StreamPluginManifest } from "./types";

export type BundledPluginModule = {
  plugin: StreamPlugin;
  manifest: StreamPluginManifest;
};

export function hasBundledModuleFolder(id: string): boolean {
  return id in BUNDLED_MODULE_LOADERS;
}

export async function importBundledPluginModule(
  id: string
): Promise<BundledPluginModule> {
  const loader = BUNDLED_MODULE_LOADERS[id];
  if (!loader) {
    throw new Error(
      `No bundled module loader for plugin "${id}". Add it to frontend/lib/plugins/moduleLoaders.ts`
    );
  }

  const mod = await loader();
  if (!mod?.plugin) {
    throw new Error(`Plugin module "${id}" did not export plugin`);
  }
  return mod;
}
