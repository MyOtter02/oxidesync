**Guides & submissions: English only.**

# TV proxy (surface: `tv-proxy`)

## Split: core vs plugin

| Layer | Owner | Responsibility |
|-------|-------|----------------|
| TV proxy host | **Core app** | `serve-tv.mjs` on :3005, start/stop via `/api/tv-proxy/*`, LAN HTTP to webOS, pairing, remote |
| Stream | **Plugin** | URL (and optional resolve) the TV should open |
| LG TV setup UI | **Core** | Settings → LG TV |

Plugins **must not** ship their own proxy daemon. Check `"tv-proxy"` **only** if you are compatible with the core proxy; otherwise omit it. You supply stream via the same resolve as Play.

## Flow

```text
Play on TV
    │
    ▼
canUseTvProxySurface() ? ──no──► button hidden
    │ yes
    ▼
Core: checkTvReady / start proxy / POST /tv-setup/play
    │
    ▼
TV opens Mac-hosted watch path with media + TMDB id
    │
    ▼
Ideally: same resolve as desktop (plugin URL)
```

## What works today for new plugins

1. **Simple embed on TV**  
   If your provider can iframe on webOS / a LAN-hosted page, `tv-proxy` + your templates may be enough once the host points TV-watch at that URL.

2. **Advanced HLS / anti-bot**  
   Use the shared Mac resolve: [`webos/scripts/resolve-stream-embed.mjs`](../../webos/scripts/resolve-stream-embed.mjs).  
   The engine (Playwright, playlist sniff, transcoding retry, cookies) is shared and contains **no** provider code.  
   Add a profile at `plugins/catalog/<your-id>/tv-resolve-profile.mjs` (auto-loaded).  
   Fields: `origin`, `buildEmbedUrl`, `servers`, `playerGlobals`, optional `messagePrefix`.  
   Optional: `TV_STREAM_PROFILE=<id>` (otherwise first loaded profile).  
   For PRs: document whether TV only needs an embed URL, or whether you ship a resolve profile.

## Checklist for `tv-proxy`

- [ ] `"tv-proxy"` in `capabilities` (together with `"play"` is typical)
- [ ] Confirm Play on TV only shows when the extension is On
- [ ] Test with LG TV setup + proxy running
- [ ] Describe in the PR if TV needs more than a plain embed URL

## Troubleshooting

| Symptom | Check |
|---------|-------|
| No Play on TV button | Extension Off, or missing `tv-proxy` |
| “TV not ready” | Core proxy / pairing (Settings → LG TV), not your plugin |
| Black screen on TV | Embed blocks TV UA / iframe; or missing LAN origin |
