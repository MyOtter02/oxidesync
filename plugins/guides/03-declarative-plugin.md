**Guides & submissions: English only.**

# Declarative plugin

Community plugins are **JSON-only**: no custom JS in the app. The host (`frontend/lib/plugins/declarative.ts`) fills URL templates.

## File layout

```text
plugins/
  my-stream/
    plugin.json          # required
    icon.svg             # required logo (square)
    header.svg           # required header background (wide)
    README.md            # optional: provider notes for reviewers
  registry.json          # add an entry here too
```

## `plugin.json` fields

| Field | Required | Description |
|-------|----------|-------------|
| `id` | yes | Unique kebab-case id (`my-stream`) |
| `name` | yes | Display name in Extensions |
| `version` | yes | Semver-like string |
| `description` | yes | Short, neutral (no “unlock Play” marketing) |
| `author` | yes | GitHub username or org |
| `icon` | yes | Logo URL (square, app path or HTTPS) |
| `headerBg` | yes | Header background (wide banner, app path or HTTPS) |
| `capabilities` | yes | Surface checklist: only what you support (see [02-surfaces](./02-surfaces.md)). Omit `tv-proxy` / `party-share` if unused |
| `resolve.movie` | yes* | HTTPS template for movies |
| `resolve.tv` | yes* | HTTPS template for series |
| `homepage` | no | Provider / docs |
| `license` | no | e.g. `MIT` |
| `builtin` | no | Only after maintainer approval (custom player). Community starts declarative; see [07-builtin](./07-builtin.md) |

\* Required for declarative (non-builtin) plugins.

## Placeholders

```text
https://example.com/embed/movie/{id}
https://example.com/embed/tv/{id}/{season}/{episode}
https://example.com/{media}/{id}?s={season}&e={episode}
```

- Only **https://** is allowed at runtime.
- `{id}` is the TMDB id (Oxidesync catalog).

## Example

See [`../catalog/example-declarative/plugin.json`](../catalog/example-declarative/plugin.json).

## Registry

The app fetches (with fallback to a bundled list):

`https://raw.githubusercontent.com/WonderWeasel01/oxidesync/main/plugins/registry.json`

After merge to `main`, the plugin appears in Extensions (may need app restart / refresh).

## Limits

| Can | Cannot |
|-----|--------|
| Embed URL from TMDB id | Run Playwright / scrape |
| Unlock play / party-share / tv-proxy surfaces | Own postMessage protocol |
| Sit next to core YouTube/files | Sideload from an arbitrary URL |

When you need a custom player or anti-bot resolve → [07-builtin](./07-builtin.md).
