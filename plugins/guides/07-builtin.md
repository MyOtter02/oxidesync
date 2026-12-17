**Guides: English only.**

# Custom modules (when declarative is not enough)

Use a custom **module** only when URL templates cannot do the job (custom iframe sync player, server switching UI, etc.).

## Prefer declarative first

| Need | Declarative `plugin.json` | Custom `module/` |
|------|---------------------------|------------------|
| `https://host/embed/{id}` | yes | no |
| Custom iframe + postMessage sync | limited | yes |
| Playwright / cookie / HLS resolve for TV | partial (core proxy) | yes + your tooling |
| Custom server switching in UI | limited | yes |

Marketplace community listings are normally **declarative** only (`resolve.movie` + `resolve.tv`). See [03-declarative-plugin](./03-declarative-plugin.md).

## When a module is required — edit these frontend files

Bundlers (Next / webpack static export) **cannot** discover variable-only imports. If you paste a plugin with `plugins/catalog/<id>/module/`, the plugin **will not load** until you wire it in the frontend.

You **may and must** edit these files so the module works:

| File | What to add |
|------|-------------|
| [`frontend/lib/plugins/moduleLoaders.ts`](../../frontend/lib/plugins/moduleLoaders.ts) | One static loader entry for your plugin id |
| [`frontend/lib/plugins/plugin-modules.d.ts`](../../frontend/lib/plugins/plugin-modules.d.ts) | A specific `declare module "@oxidesync-plugins/<id>/module"` |

If the loader is missing, runtime fails with:

```text
No bundled module loader for plugin "<id>". Add it to frontend/lib/plugins/moduleLoaders.ts
```

### Example loader entry

In `moduleLoaders.ts`:

```ts
export const BUNDLED_MODULE_LOADERS: Record<
  string,
  () => Promise<LoadedModule>
> = {
  "my-stream": () => import("@oxidesync-plugins/my-stream/module"),
};
```

In `plugin-modules.d.ts` (in addition to the wildcard, add a concrete module when needed):

```ts
declare module "@oxidesync-plugins/my-stream/module" {
  import type { StreamPlugin, StreamPluginManifest } from "./types";
  export const plugin: StreamPlugin;
  export const manifest: StreamPluginManifest;
}
```

Also keep `plugins/registry.json` in sync if the module is a shipped/registry plugin (see comments in `moduleLoaders.ts`).

### Layout

```text
plugins/catalog/my-stream/
  plugin.json
  module/                 # custom player / sync code
    index.ts              # exports plugin + manifest
frontend/lib/plugins/
  moduleLoaders.ts        # REQUIRED loader entry
  plugin-modules.d.ts     # REQUIRED typings when TS needs them
```

## Ownership / PR practice

- **Declarative catalog PRs** (`plugin.json` only) — preferred for Marketplace; no frontend wiring.
- **Module plugins** — allowed in a **local fork** (and in a PR only when maintainers agree). If the plugin needs a module to work, **include the `moduleLoaders.ts` / `plugin-modules.d.ts` edits in the same change**; otherwise the module never loads.
- Official builds do not silently invent loaders — missing wiring is a hard error on purpose.

## Contract (`StreamPlugin`)

See `frontend/lib/plugins/types.ts`. Core UI must **not** branch on plugin ids. Use host helpers such as:

- `getActiveStreamPluginPlayer()` / `activePluginOwnsEmbedUrl()`
- `getActivePluginPreferredServer()` / `cycleActivePluginServer()`
- `parseSeriesPlaying` / `resolveNextEpisode` on `StreamPlugin`

Register an optional sync React player with `registerStreamPluginPlayer(id, Component)` from your module when you need Oxide transport (±10 / seek) against a custom embed.

## Sandbox

Custom code must not get ambient access to the whole app. See [Sandbox & permissions](./08-sandbox.md). Prefer declarative plugins whenever templates are enough.
