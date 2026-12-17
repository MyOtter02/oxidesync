**Guides: English only.**

# CineSrc

Optional stream provider for [Oxidesync](https://github.com/WonderWeasel01/oxidesync).

Uses a custom sync iframe player so Oxide **−10 / +10**, scrub, and the progress bar talk to [cinesrc.st](https://cinesrc.st) via `cinesrc:command` / `cinesrc:timeupdate`.

## Author

- GitHub: **MyOtter02**
- Provider host: [cinesrc.st](https://cinesrc.st) (third-party; not affiliated with Oxidesync core)

## Surfaces

| Capability | Effect |
|------------|--------|
| `play` | Play / Continue Watching |
| `tv-proxy` | Play on TV via core proxy |
| `party-share` | Catalog embeds in watch rooms |
| `series-next` | Soft next-episode helpers |

## Why a module?

Declarative URL templates alone cannot drive CineSrc’s postMessage API. This pack ships `module/Player.tsx`, which:

- Sends `{ type: "cinesrc:command", command: "seek", args: [time] }` for Oxide seek / ±10
- Listens for `cinesrc:timeupdate` / `loadedmetadata` for the progress bar
- Keeps `controls=false` on desktop so Oxide owns the chrome

Frontend wiring (required — see [07-builtin](../../guides/07-builtin.md)):

- `frontend/lib/plugins/moduleLoaders.ts`
- `frontend/lib/plugins/plugin-modules.d.ts`
- `plugins/registry.json`

## Layout

```text
plugins/catalog/cinesrc/
  plugin.json
  icon.png / header.png
  module/                 # StreamPlugin + sync player
  tv-resolve-profile.mjs  # TV Mac-resolve profile (auto-loaded)
```

## License

Plugin wrapper code in this repo: MIT.  
Stream host at cinesrc.st remains that provider’s terms.
