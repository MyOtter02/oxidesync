**Guides: English only.**

# Quick start: publish your first plugin

Goal: a **declarative** plugin in **your** GitHub repo that maps TMDB id → HTTPS embed URL.

Oxidesync will **not** merge your plugin source. Users install from your raw `plugin.json` URL.

## 1. Copy the template into your repo

From this project (or download the folder):

```bash
cp -R plugins/catalog/example-declarative ~/src/my-oxidesync-plugin
cd ~/src/my-oxidesync-plugin
# init git, push to github.com/you/my-oxidesync-plugin
```

Edit `plugin.json`:

```json
{
  "id": "my-stream",
  "name": "My Stream",
  "version": "1.0.0",
  "description": "Optional stream provider extension.",
  "author": "your-github-username",
  "icon": "https://raw.githubusercontent.com/you/my-oxidesync-plugin/main/icon.svg",
  "headerBg": "https://raw.githubusercontent.com/you/my-oxidesync-plugin/main/header.svg",
  "homepage": "https://example.com",
  "repository": "https://github.com/you/my-oxidesync-plugin",
  "license": "MIT",
  "capabilities": ["play", "tv-proxy", "party-share"],
  "permissions": ["resolve-https", "embed-frame"],
  "resolve": {
    "movie": "https://example.com/embed/movie/{id}",
    "tv": "https://example.com/embed/tv/{id}/{season}/{episode}"
  }
}
```

Use **HTTPS** URLs for `icon` / `headerBg` so installs work without bundling assets into Oxidesync.

**Check `capabilities`:** only what you support. See [Surfaces](./02-surfaces.md).

## 2. What templates mean

| Placeholder | Meaning |
|-------------|---------|
| `{id}` | TMDB movie/tv id |
| `{season}` | Season (default 1) |
| `{episode}` | Episode (default 1) |
| `{media}` | `movie` or `tv` |

The app builds the URL. Your plugin runs **no** custom JavaScript inside Oxidesync.

## 3. Users install

1. Publish the repo (public).
2. Raw manifest URL, e.g.  
   `https://raw.githubusercontent.com/you/my-oxidesync-plugin/main/plugin.json`
3. In Oxidesync: **Settings → Extensions** → paste URL → read the third-party warning → confirm.
4. Optional: PR a **link only** into [`../community.json`](../community.json).

## 4. Test

1. Run Oxidesync desktop / frontend.
2. Install via URL as above.
3. Check Play / Play on TV / watch-room catalog for the surfaces you declared.

## Next

- [Declarative details](./03-declarative-plugin.md)
- [Sandbox & permissions](./08-sandbox.md)
- [CONTRIBUTING](./CONTRIBUTING.md)
