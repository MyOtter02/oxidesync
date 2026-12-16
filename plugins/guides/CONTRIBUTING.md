**English only for guides and `plugin.json` text.**

# Publishing a community plugin

Oxidesync is a **catalog / list library**. Streaming is optional and unlocked by **plugins that live in the author’s own repository**.

**Oxidesync does not merge plugin implementation into this repo and does not ship third-party stream code in official builds.** Authors own their code, license, and updates. Users install plugins themselves and see a third-party warning.

## What Oxidesync owns

- The **plugin API** (`plugin.json` shape, capabilities, declarative resolve templates).
- The **TV proxy host** and catalog UI (core).
- An optional **community directory** of *links* ([`../community.json`](../community.json)) — not an endorsement.

## What you own

- Your GitHub (or other) repo under **your** name and license.
- Publishing releases / `plugin.json` yourself.
- Support and liability for what your plugin does.

## Plugin surfaces (check only what you support)

In `plugin.json`, **`capabilities` is a checklist**. Include a surface only if it works. Omit the rest.

| Check | Capability | Unlocks |
|-------|------------|---------|
| ☐ | `play` | Play / Continue Watching in the library |
| ☐ | `tv-proxy` | Play on TV / Send to TV (core proxy + your URL) |
| ☐ | `party-share` | Catalog in the watch room |
| ☐ | `series-next` | Soft next-episode helpers |
| ☐ | `intro-skip` | Skip intro / credits companion |

App helpers: `frontend/lib/plugins/surfaces.ts`.

## Prefer declarative (no custom JS)

Declarative plugins map TMDB ids → HTTPS embed URLs. The app builds the URL; **your plugin runs no custom JavaScript** inside Oxidesync. That is the supported path for community installs.

```json
{
  "id": "example-stream",
  "name": "Example Stream",
  "version": "1.0.0",
  "description": "Optional stream provider extension.",
  "author": "your-github-username",
  "icon": "https://raw.githubusercontent.com/you/your-plugin/main/icon.svg",
  "headerBg": "https://raw.githubusercontent.com/you/your-plugin/main/header.svg",
  "homepage": "https://example.com",
  "repository": "https://github.com/you/your-plugin",
  "license": "MIT",
  "capabilities": ["play", "tv-proxy", "party-share"],
  "permissions": ["resolve-https", "embed-frame"],
  "resolve": {
    "movie": "https://example.com/embed/movie/{id}",
    "tv": "https://example.com/embed/tv/{id}/{season}/{episode}"
  }
}
```

**Required:** square `icon`, wide `headerBg` (HTTPS URLs), and `repository` pointing at **your** source.

Placeholders: `{id}`, `{season}`, `{episode}`, `{media}`.

See [Quick start](./01-quick-start.md), [Sandbox & permissions](./08-sandbox.md).

## How users install

1. Publish `plugin.json` (and assets) on **your** repo.
2. User opens **Settings → Extensions**, pastes the raw `plugin.json` URL (or picks a community link), reads the **third-party** warning, and confirms.
3. Optional: open a PR that **only** adds a link entry to [`../community.json`](../community.json) (metadata + URLs — **no plugin source**). Maintainers may merge links without endorsing the plugin.
4. Users can **upvote / downvote** community links and installed third-party plugins on their own device. Scores sort the local list; they are **not** a global Oxidesync ranking or endorsement.

## What not to do

- Do **not** open PRs that add `plugins/catalog/<id>/module` or other stream implementation into Oxidesync.
- Do **not** expect Oxidesync to review or warranty your plugin.
- Do **not** claim Oxidesync affiliation or official status.

## Custom players / modules

Custom iframe players and resolve modules stay in **your** project. Official Oxidesync builds do not load arbitrary remote JavaScript modules. See [Builtin / modules](./07-builtin.md) and [Sandbox](./08-sandbox.md).

## Core repo contributions (API docs only)

Fixes to guides, `plugin.json` schema docs, or community **link** entries use a normal PR to this repo with a **DCO** `Signed-off-by` line. See the root [CONTRIBUTING.md](../../CONTRIBUTING.md).
