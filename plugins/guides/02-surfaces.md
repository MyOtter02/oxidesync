**Guides & submissions: English only.**

# Surfaces: how plugins connect to the app

A **surface** is a named touchpoint in Oxidesync. Plugins unlock them via `capabilities` in `plugin.json`. With no active plugin, the UI stays a pure library (no Play, no catalog embeds in party).

App source: `frontend/lib/plugins/surfaces.ts`.

## Overview

```text
┌─────────────────────────────────────────────────────────┐
│  CORE APP (always)                                      │
│  Catalog, lists, bookmarks, YouTube/HLS/file in party,│
│  TV proxy host (start/stop, LAN, pairing)               │
└───────────────┬─────────────────────────┬───────────────┘
                │                         │
     capabilities unlock            resolvePlay / parseInput
                │                         │
                ▼                         ▼
┌───────────────────────┐     ┌───────────────────────────┐
│  Surfaces (UI)        │     │  Your plugin              │
│  play                 │◄────│  resolve templates        │
│  tv-proxy             │     │  (or builtin code)        │
│  party-share          │     └───────────────────────────┘
│  series-next          │
└───────────────────────┘
```

## Surface reference

| Surface id | Capability in JSON | What happens in the app |
|------------|--------------------|-------------------------|
| `play` | `"play"` | Play / Continue Watching in the solo library. Watch page calls `resolvePlay(title)`. |
| `tv-proxy` | `"tv-proxy"` | Play on TV / Send to TV. **The proxy process is core**; your plugin only supplies the stream URL via the same resolve. |
| `party-share` | `"party-share"` | Catalog in the watch room, Share party from a title, paste parsed by the active plugin (`parseInput` / templates). |
| `series-next` | `"series-next"` | Soft “next episode” in party when the URL shape is supported. |
| `intro-skip` | `"intro-skip"` | Skip Intro / Skip Credits during playback. Companion plugins can stay enabled alongside the active stream provider. |

## Checklist in `capabilities` (required choice)

In `plugin.json` you **check only** the surfaces your plugin actually supports. Missing capability = that feature stays off for the user (no Play on TV button, no party catalog, etc.).

| Check | Capability | When to include it |
|-------|------------|--------------------|
| ☐ | `"play"` | Almost always: your provider can play movies/shows in solo |
| ☐ | `"tv-proxy"` | Embed/stream works via the core TV proxy (Play on TV). Otherwise **omit** |
| ☐ | `"party-share"` | Catalog / share in watch room via your resolve. Otherwise **omit** |
| ☐ | `"series-next"` | Only if your TV URLs have a stable season/episode form |
| ☐ | `"intro-skip"` | Companion only: Skip Intro / Skip Credits (no stream `resolve`) |

**Play-only** (no TV, no party catalog):

```json
"capabilities": ["play"]
```

**Full embed provider** (desktop + TV + party):

```json
"capabilities": ["play", "tv-proxy", "party-share"]
```

In the PR, list which boxes you checked and why (e.g. “TV not tested → no `tv-proxy`”).

## Multiple plugins

Only **one** stream plugin is active at a time (Settings → Extensions → Use/On). Surfaces follow the active plugin.

## What surfaces are not

- They do not replace YouTube / file upload in the watch room (that is core).
- They do not mean you may run arbitrary code in the user’s app.
- They do not mean you own the TV proxy; you hook into it.
