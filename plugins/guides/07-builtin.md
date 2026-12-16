**Guides & submissions: English only.**

# Builtin plugins

Use builtin **only** when declarative templates are not enough.

## When

| Need | Declarative | Builtin |
|------|-------------|---------|
| `https://host/embed/{id}` | yes | no |
| Custom iframe + postMessage (play/pause/seek sync) | no | yes |
| Playwright / cookie / HLS resolve for TV | partial (core proxy) | yes + agreement on proxy hooks |
| Custom server switching in UI | limited | yes |

## Adding a module plugin

1. Put code in `plugins/catalog/<id>/module/` + `plugin.json`
2. Add an entry in `plugins/registry.json` with `"builtin": true`
3. Add a static loader in `frontend/lib/plugins/moduleLoaders.ts` (required for desktop static export)
4. Optional TV: `plugins/catalog/<id>/tv-resolve-profile.mjs`

The app loads modules through `moduleLoaders.ts` (one import path per builtin id). Core UI still must not branch on plugin ids.

Core UI must **not** check plugin ids. Use instead:

- `getActiveStreamPluginPlayer()` / `activePluginOwnsEmbedUrl()`
- `getActivePluginPreferredServer()` / `cycleActivePluginServer()`
- `parseSeriesPlaying` / `resolveNextEpisode` on `StreamPlugin`

Only plugins **enabled at launch** are loaded in the session. Enabling a new module plugin → restart prompt.

Declarative community plugins remain the preferred path when templates are enough.

## Contract (`StreamPlugin`)

See `frontend/lib/plugins/types.ts`:

```ts
interface StreamPlugin {
  manifest: StreamPluginManifest;
  resolvePlay(title, options?): Promise<PlaySource | null>;
  parseInput?(input): PlaySource | null | Promise<...>;  // party paste
  isEmbedUrl?(url): boolean;
  getPreferredServer?(): string | null;
  cyclePreferredServer?(): string | null;
}
```

## Surfaces

Same capabilities as declarative plugins (`play`, `tv-proxy`, `party-share`, `series-next`).

## Review

Builtin PRs are larger: security, maintenance, player sync, TV behavior. Expect more review rounds than a JSON plugin.

## TV proxy

The proxy host stays core. Builtin may:

- supply URL / resolve to the host
- optionally propose generic hooks in `serve-tv.mjs` (separate agreement)

Builtin must not replace the whole proxy stack with a parallel daemon without maintainer approval.
