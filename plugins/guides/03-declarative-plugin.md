**Guides: English only.**

# Declarative plugin

Community plugins are **JSON-only**: no custom JS in Oxidesync. The host (`frontend/lib/plugins/declarative.ts`) fills URL templates.

Publish the pack in **your** repo. Official builds do not merge your source.

## File layout (in your repository)

```text
my-oxidesync-plugin/
  plugin.json          # required (served as raw URL)
  icon.svg             # required logo (square) — link via HTTPS in plugin.json
  header.svg           # required header background (wide)
  README.md            # optional
```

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
| `repository` | yes* | Your source repo URL |
| `capabilities` | yes | Surface checklist (see [02-surfaces](./02-surfaces.md)) |
| `permissions` | recommended | e.g. `["resolve-https","embed-frame"]` — see [08-sandbox](./08-sandbox.md) |
| `resolve.movie` | yes | HTTPS template for movies |
| `resolve.tv` | yes | HTTPS template for series |
| `homepage` | no | Provider / docs |
| `license` | no | e.g. `MIT` |
| `builtin` | no | Do **not** set for community plugins |

\* Required for community installs so users can open your source.

## Placeholders

| Token | Replaced with |
|-------|----------------|
| `{id}` | TMDB id |
| `{season}` | season number |
| `{episode}` | episode number |
| `{media}` | `movie` or `tv` |

## Progress + skip bridge (recommended)

Oxide drives **−10 / +10 / seek / Skip Intro** via `postMessage` into your embed, and listens for progress back.

**Host → embed** (your player should honor at least one):

```js
{ type: "oxidesync:command", command: "seek", time: 120 }
{ type: "oxidesync:command", command: "skip", delta: 10 }
{ type: "oxidesync:command", command: "play" | "pause" }
```

**Embed → host** (so the timer and skip marks stay correct):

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

If the embed never reports time, Oxide falls back to a local clock seeded from resume + TMDB episode/movie runtime.

## Install

Users install from **Settings → Extensions** after your link lands in [`../community.json`](../community.json). They confirm the third-party warning, then Install pulls your raw `plugin.json`.

See [Quick start](./01-quick-start.md) and [CONTRIBUTING](./CONTRIBUTING.md).
