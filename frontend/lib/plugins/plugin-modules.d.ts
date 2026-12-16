/**
 * Ambient typing for plugin module imports.
 * Keeps provider sources out of the TypeScript project graph (see tsconfig exclude).
 * Add a specific declare module when you paste a community plugin with a module/.
 */
declare module "@oxidesync-plugins/*/module" {
  import type { StreamPlugin, StreamPluginManifest } from "./types";
  export const plugin: StreamPlugin;
  export const manifest: StreamPluginManifest;
}
