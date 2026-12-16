**Submissions: English only.**

# Contributing stream plugins

Oxidesync is a **catalog / list library** by default. Streaming is optional and only available through **reviewed plugins**.

**Full guides (English only):** see this folder — start with [Quick start](./01-quick-start.md).

**PRs, `plugin.json` fields (name/description), and review notes must be in English.**

The **TV proxy host** (LAN server, pairing, Play on TV shell) is **core**. Plugins do not ship their own proxy; they unlock the **`tv-proxy` surface** and supply stream URLs.

## Plugin surfaces (check only what you support)

In `plugin.json`, **`capabilities` is a checklist**. Include a surface only if your plugin actually works with it. Omit the rest; the UI will stay off for those features.

| Check | Capability | Unlocks |
|-------|------------|---------|
| ☐ | `play` | Play / Continue Watching in the library |
| ☐ | `tv-proxy` | Play on TV / Send to TV (core proxy + your URL) |
| ☐ | `party-share` | Catalog in the watch room, share party from a title |
| ☐ | `series-next` | Soft next-episode helpers |

Examples: play-only → `["play"]`. Full embed provider → `["play", "tv-proxy", "party-share"]`.

App helpers: `frontend/lib/plugins/surfaces.ts`.

## Rules

1. **No arbitrary sideloading.** Only plugins listed in `plugins/registry.json` after merge.
2. **Pull requests required.** Maintainers review before the extension appears under **Settings → Extensions**.
3. **Prefer declarative plugins** (HTTPS URL templates, no custom JS). See [03-declarative-plugin.md](./03-declarative-plugin.md).
4. **Builtin** (custom player / resolve) only when templates are not enough, and only after maintainer review. Prefer declarative first. See [07-builtin.md](./07-builtin.md). Builtin PRs must also add a loader line in `frontend/lib/plugins/moduleLoaders.ts`.

### Minimal declarative example

```json
{
  "id": "example-stream",
  "name": "Example Stream",
  "version": "1.0.0",
  "description": "Optional stream provider extension.",
  "author": "your-github-username",
  "icon": "icon.svg",
  "headerBg": "header.svg",
  "license": "MIT",
  "capabilities": ["play", "tv-proxy", "party-share"],
  "resolve": {
    "movie": "https://example.com/embed/movie/{id}",
    "tv": "https://example.com/embed/tv/{id}/{season}/{episode}"
  }
}
```

**Required branding:** every plugin must ship a square `icon` (logo) and a wide `headerBg` (header background). The Extensions card will not install without both.

Placeholders: `{id}`, `{season}`, `{episode}`, `{media}`.

## How to submit

1. Fork [WonderWeasel01/oxidesync](https://github.com/WonderWeasel01/oxidesync).
2. Copy `plugins/catalog/example-declarative/` → `plugins/catalog/<your-id>/`.
3. Edit `plugin.json` and add the same entry to `plugins/registry.json`.
4. Open a PR: provider, **which capability checkboxes you marked** (and why any were left off), ToS/legal notes, desktop vs TV testing.
5. After merge (and release if needed), users can turn it **On** under Settings → Extensions.

## Without a plugin

- Browse / lists / bookmarks work.
- Watch room still supports YouTube, HLS, direct links, and file upload.
- Play, Play on TV, and party catalog stay off until a matching surface is active.

## Security

- Downloads (if any) must be HTTPS on `github.com` / `raw.githubusercontent.com` for this project.
- Declarative plugins cannot run custom code.
- Broken or malicious plugins will be removed from the registry.
