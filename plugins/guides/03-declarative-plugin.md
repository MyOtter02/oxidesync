**Guides: English only.**

# Declarative plugin

Community plugins are **JSON-only**: no custom JS in Oxidesync. The host (`frontend/lib/plugins/declarative.ts`) fills URL templates.

PR the pack under **`plugins/catalog/<id>/`**. Marketplace indexes every non-template `plugin.json` there.

## File layout (in Oxidesync)

```text
plugins/catalog/my-stream/
  plugin.json          # required — Marketplace + install source
  README.md            # optional
```

Point `icon` / `headerBg` at HTTPS images (your CDN, GitHub raw, etc.).

## `plugin.json` fields

| Field | Required | Description |
|-------|----------|-------------|
| `id` | yes | Unique kebab-case id (`my-stream`) |
| `name` | yes | Display name in Extensions |
| `version` | yes | Semver-like string |
| `description` | yes | Short, neutral |
| `author` | yes | GitHub username or org |
| `icon` | yes | Logo HTTPS URL (square) |
| `headerBg` | yes | Header HTTPS URL (wide) |
| `repository` | recommended | Source / docs repo URL |
| `capabilities` | yes | Surface checklist (see [02-surfaces](./02-surfaces.md)) |
| `permissions` | recommended | e.g. `["resolve-https","embed-frame"]` — see [08-sandbox](./08-sandbox.md) |
| `resolve.movie` | yes | HTTPS template for movies |
| `resolve.tv` | yes | HTTPS template for series |
| `homepage` | no | Provider / docs |
| `license` | no | e.g. `MIT` |
| `template` | no | `true` = skip Marketplace (examples only) |
| `builtin` | no | Do **not** set for community plugins |

## Placeholders

| Token | Replaced with |
|-------|----------------|
| `{id}` | TMDB id |
| `{season}` | season number |
| `{episode}` | episode number |
| `{media}` | `movie` or `tv` |

## Progress + skip bridge (recommended)

Oxide drives **−10 / +10 / seek / Skip Intro** via `postMessage` into your embed, and listens for progress back.

**Host → embed:**

```js
{ type: "oxidesync:command", command: "seek", time: 120 }
{ type: "oxidesync:command", command: "skip", delta: 10 }
{ type: "oxidesync:command", command: "play" | "pause" }
```

**Embed → host:**

```js
parent.postMessage({
  type: "oxidesync:progress",
  currentTime: 42.5,
  duration: 1380,
  playing: true
}, "*");
```

Your embed can also ask Oxide to skip/seek:

```js
parent.postMessage({ type: "oxidesync:control", action: "skip", delta: 10 }, "*");
parent.postMessage({ type: "oxidesync:control", action: "seek", time: 90 }, "*");
```

If the embed never reports time, Oxide falls back to a local clock seeded from resume + TMDB runtime.

## Install

Users install from **Settings → Extensions** after your catalog folder is merged. They confirm the third-party warning, then Install enables the bundled `plugin.json`.

See [Quick start](./01-quick-start.md) and [CONTRIBUTING](./CONTRIBUTING.md).
