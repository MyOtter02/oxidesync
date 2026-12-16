# OxideSolo — LG webOS TV app

Packaged solo browse/play experience for LG TVs ([webOS TV](https://webostv.developer.lge.com/develop/getting-started/developer-mode-app)).

## Install variants

Two builds live under `webos/`:

| Variant | Command | Output | Use when |
| --- | --- | --- | --- |
| **light** (recommended) | `npm run build:light` | `webos/dist/light/*.ipk` | Thin shell. Catalog + streams run on the Mac TV device (`:3005`). |
| **default** | `npm run build:default` | `webos/dist/default/*.ipk` | Full offline Next.js package (larger). |

Aliases: `build` / `build:hosted` / `package:light` → light · `build:full` / `package:default` → default.

## 1. Add your TMDB key

```bash
cp webos/data/config.example.json webos/data/config.local.json
# edit TMDB_API_KEY (required for full/default IPK; also used by desktop release builds)
```

Or:

```bash
export TMDB_API_KEY=your_v3_key
```

Local runtime files live in `webos/data/` (`config.local.json`, bookmarks, continue watching, plugins snapshot). `config.local.json` is gitignored.

## 2. Build

```bash
cd webos
npm install
npm run build:light      # or: npm run build:default
```

Creates:

- `webos/dist/app/` — last packaged app folder
- `webos/dist/light/` or `webos/dist/default/` — variant IPK + `VARIANT` marker
- `webos/dist/*.ipk` — light also copied to dist root for older tooling

Requires [`@webos-tools/cli`](https://www.npmjs.com/package/@webos-tools/cli) (see `webos/tools`).

## 3. Install on TV (Developer Mode)

1. Install **Developer Mode** from LG Content Store and enable it
2. CLI: `cd webos/tools && npm install`
3. Pair the TV: `ares-setup-device`
4. Install light: `ares-install --device <tv-name> ./dist/light/com.oxidesync.solo_*_all.ipk`
5. Or default: `ares-install --device <tv-name> ./dist/default/com.oxidesync.solo_*_all.ipk`
6. Launch: `ares-launch --device <tv-name> com.oxidesync.solo`

Official guide: [Developer Mode App](https://webostv.developer.lge.com/develop/getting-started/developer-mode-app)

## Notes

- **Light** does not embed the full UI. The Mac must run the TV proxy (`npm run tv-proxy` or Oxidesync → Start TV proxy).
- **Default** embeds more of the Solo UI in the IPK; Mac proxy is still used for many streams.
- Watch-party hosting still needs the Tauri app (`tauri/`).
- The TMDB key may be baked into static JS (anyone who unpacks the IPK can read it). Restrict the key in the TMDB dashboard if possible.
- **Profiles** (up to 5): pick a user on launch. Plugins, continue watching, and bookmarks are per profile under `webos/data/profiles/<id>/`, with metadata in `webos/data/.profiles.json`.
