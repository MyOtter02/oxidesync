<h1 align="center">
  Oxidesync themes
</h1>

<p align="center">
  <strong>Community theme marketplace for Settings → Themes.<br>
  Reviewed packs only — submit via pull request.</strong>
</p>

<p align="center">
  <a href="guides/CONTRIBUTING.md"><img src="https://img.shields.io/badge/Contribute-PR-ff69b4?style=for-the-badge" alt="Contribute"></a>
  <a href="registry.json"><img src="https://img.shields.io/badge/Registry-JSON-green?style=for-the-badge" alt="Registry"></a>
</p>

<p align="center"><strong>Guides and theme submissions are English only.</strong></p>

Oxidesync ships a few bundled themes. Community themes unlock after a maintainer merges your PR into this folder and the app registry.

---

## Guides

| Guide | Contents |
|-------|----------|
| [CONTRIBUTING](./guides/CONTRIBUTING.md) | Fork → pack → **≥3 screenshots** → PR rules |
| [STYLING](../frontend/STYLING.md) | Tokens, selectors, local CSS override |

---

## Folders

| Path | Role |
|------|------|
| [`registry.json`](./registry.json) | Official list the Themes marketplace reads |
| [`guides/`](./guides/) | Contributor rules (English only) |
| [`catalog/<theme-id>/`](./catalog/) | Reviewed themes + the example template |
| [`catalog/example-theme/`](./catalog/example-theme/) | Copy as a template (not in the registry) |

---

## Important

- **No arbitrary sideloading into the marketplace.** Local zip/CSS still works for personal use under Custom CSS.
- **Pull requests required.** Maintainers review before a theme appears under **Settings → Themes**.
- **At least 3 screenshots** per theme (home / player / settings or equivalent).
- **`pack.json`, screenshot captions, and PR text must be in English.**
