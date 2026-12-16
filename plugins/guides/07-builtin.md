**Guides: English only.**

# Custom modules (outside Oxidesync)

Use a custom **module** only when declarative templates are not enough.

## When

| Need | Declarative | Custom module |
|------|-------------|----------------|
| `https://host/embed/{id}` | yes | no |
| Custom iframe + postMessage sync | no | yes (in **your** project) |
| Playwright / cookie / HLS resolve for TV | partial (core proxy) | yes + your tooling |
| Custom server switching in UI | limited | yes (in **your** project) |

## Ownership

Official Oxidesync builds **do not** merge or ship third-party module source (`plugins/catalog/<id>/module`). That keeps distribution and authorship with **you**.

- Publish modules in **your** repository under **your** license.
- Users who need custom players today typically **fork** Oxidesync or wait for a future sandboxed remote-module loader.
- PRs that add stream module code to this repo will be closed. See [CONTRIBUTING](./CONTRIBUTING.md).

## Contract (`StreamPlugin`)

See `frontend/lib/plugins/types.ts`. Core UI must **not** branch on plugin ids. Use host helpers such as:

- `getActiveStreamPluginPlayer()` / `activePluginOwnsEmbedUrl()`
- `getActivePluginPreferredServer()` / `cycleActivePluginServer()`
- `parseSeriesPlaying` / `resolveNextEpisode` on `StreamPlugin`

## Sandbox

Custom code must not get ambient access to the whole app. See [Sandbox & permissions](./08-sandbox.md). Prefer declarative plugins whenever templates are enough.
