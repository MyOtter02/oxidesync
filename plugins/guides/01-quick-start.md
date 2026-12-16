**Guides & submissions: English only.**

# Quick start: your first plugin

Goal: a declarative plugin that maps TMDB id → HTTPS embed URL, and can unlock Play + watch room.

## 1. Copy the template

```bash
cp -R plugins/catalog/example-declarative plugins/catalog/my-stream
```

Edit `plugins/catalog/my-stream/plugin.json`:

```json
{
  "id": "my-stream",
  "name": "My Stream",
  "version": "1.0.0",
  "description": "Optional stream provider extension.",
  "author": "your-github-username",
  "icon": "icon.svg",
  "headerBg": "header.svg",
  "homepage": "https://example.com",
  "license": "MIT",
  "capabilities": ["play", "tv-proxy", "party-share"],
  "resolve": {
    "movie": "https://example.com/embed/movie/{id}",
    "tv": "https://example.com/embed/tv/{id}/{season}/{episode}"
  }
}
```

`icon` (logo) and `headerBg` (header background) are required. Replace the SVG files in the folder with your own assets.

**Check `capabilities`:** keep only what you support. Play-only = `["play"]`. Add `"tv-proxy"` only if Play on TV works via the core proxy, and `"party-share"` only if watch-room catalog/share works. See [Surfaces](./02-surfaces.md).

## 2. Register it

Add the same object to [`../registry.json`](../registry.json) under `plugins`.

## 3. What templates mean

| Placeholder | Meaning |
|-------------|---------|
| `{id}` | TMDB movie/tv id |
| `{season}` | Season (default 1) |
| `{episode}` | Episode (default 1) |
| `{media}` | `movie` or `tv` |

The app builds the URL. Your plugin runs **no** custom JavaScript.

## 4. Test locally (after merge / in your branch)

1. Build/run desktop or frontend as usual.
2. **Settings → Extensions** → turn your plugin **On**.
3. Check:
   - Library: Play button appears
   - Title: Play on TV (also needs `tv-proxy` + LG TV setup)
   - Watch room: Catalog choice (needs `party-share`)

## 5. Open a PR

See [CONTRIBUTING.md](./CONTRIBUTING.md).

Describe in the PR:

- Which provider / embed host
- Which surfaces (`play`, `tv-proxy`, `party-share`, …)
- Any ToS / legal constraints

## Next steps

- [Surfaces](./02-surfaces.md) — pick the right capabilities  
- [TV proxy](./05-tv-proxy.md) — what core does vs you  
- [Watch room](./06-watch-room.md) — catalog and party  
