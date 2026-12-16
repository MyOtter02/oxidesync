# Oxidesync (Tauri app)

**Oxidesync** native shell — Rust backend + UI packaged with Tauri (macOS today; Linux later). Open the app and everything runs locally: no separate terminals.

## Requirements

- Rust 1.75+
- Node.js 22+
- Xcode Command Line Tools (macOS)
- **TMDB API key** for catalog (baked into installers — end users do not enter one)

Set the key before release builds (never commit it):

```bash
# Option A — environment (used by CI via GitHub secret TMDB_API_KEY)
export TMDB_API_KEY=your_v3_key

# Option B — gitignored local file
cp ../webos/data/config.example.json ../webos/data/config.local.json
# edit TMDB_API_KEY in config.local.json
```

`npm run build` / `npm run package` **fail** if the key is missing, so every shipped binary includes catalog OOTB.

## Development

```bash
cd tauri
npm install
npm run dev
```

This builds the backend sidecar, exports the frontend, starts the Rust server on `127.0.0.1:8080`, and opens the Oxidesync window.

## Production build (.app / .dmg / delingspakke)

```bash
cd tauri
npm install
npm run package
```

**Send til andres Mac:** filer i `tauri/dist/`:

| Fil | Brug |
|-----|------|
| `Oxidesync-0.1.0-macOS.dmg` | Recommended — drag Oxidesync to Applications |
| `Oxidesync-0.1.0-macOS.zip` | Alternative — unzip and drag `.app` to Applications |
| `INSTALL.txt` | Short install instructions for recipients |

The `.dmg` is built from the Tauri `.app` plus branded art (`frontend/public/background.png`, scaled to 640×400). Layout: Oxidesync left → Applications right. `npm run package` runs Tauri for the `.app` only, then `dmgbuild` via `tauri/dmg/settings.py`.

AirDrop, e-mail eller cloud — begge formater virker.

### Code signing / notarization

For clean double-click installs on other Macs:

1. Apple Developer → **Developer ID Application** certificate
2. `export APPLE_SIGNING_IDENTITY="Developer ID Application: Dit Navn (TEAMID)"`
3. Notarization: `APPLE_ID`, `APPLE_PASSWORD` (app-specific), `APPLE_TEAM_ID`
4. Kør `npm run package:app`

Hvis appen allerede er bygget og du kun vil lave `dist/` igen:

```bash
npm run package:dist
```

Rå build-output: `tauri/src-tauri/target/release/bundle/`

## How it works

1. Oxidesync starter **backend in-process** når appen åbnes — ingen terminal, ingen sidecar
2. Static frontend (Next.js export) serves via backend på localhost
3. Data (uploads) is stored in `~/Library/Application Support/app.oxidesync.desktop/data/`
4. Paste your ngrok authtoken on the home screen before creating a room — ngrok is bundled in the app

## App icon

Icons are generated from the OXIDE SYNC wordmark (`frontend/public/oxidelogo2.png`),
padded to a square source at `src-tauri/icons/app-icon-source.png`:

```bash
cd tauri
# Recreate the square source if the wordmark changed, then:
npx tauri icon src-tauri/icons/app-icon-source.png
```
