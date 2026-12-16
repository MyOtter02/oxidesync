# Oxidesync website

Marketing site for [Oxidesync](https://github.com/WonderWeasel01/oxidesync), plus a small API the desktop app calls on launch to detect new GitHub Releases.

## Run locally

```bash
cd website
cp .env.example .env.local
npm install
npm run dev
```

Open [http://localhost:3100](http://localhost:3100).

## Environment

| Variable | Default | Purpose |
|----------|---------|---------|
| `GITHUB_OWNER` | `WonderWeasel01` | Release repo owner |
| `GITHUB_REPO` | `oxidesync` | Release repo name |
| `GITHUB_TOKEN` | (empty) | Optional; higher GitHub API rate limits |
| `NEXT_PUBLIC_SITE_URL` | `http://localhost:3100` | Canonical site URL |

In the **app** frontend, set:

```env
NEXT_PUBLIC_UPDATE_URL=http://localhost:3100
```

(or your deployed website origin). The desktop shell checks `/api/updates/check` once on launch.

## API (used by the app, not shown on the landing page)

```http
GET /api/updates/check?version=0.1.0&platform=darwin
GET /api/releases/latest
```

Returns whether a newer GitHub release exists and a direct download URL when assets are attached. CORS is open so the Tauri webview can call it.

## Publish a release

1. Build the Tauri `.dmg` (see `../tauri/README.md`)
2. Create a GitHub Release with tag `vX.Y.Z`
3. Attach platform assets (names should include `mac`/`darwin`/`dmg`, etc.)
4. Next desktop launch picks it up via the update API
