**Submissions: English only.**

# Contributing themes

Oxidesync themes restyle the UI through `:root` tokens and CSS overrides. The in-app **Settings → Themes** marketplace only lists packs that are **reviewed and merged**.

Local **Download zip / Upload zip** is for personal sharing. Official marketplace entries require a **GitHub pull request**.

## Rules

1. **No sideloading into the marketplace.** Only themes listed in `themes/registry.json` after merge.
2. **Pull requests required.** Maintainers review before the theme appears under **Settings → Themes**.
3. **Minimum 3 screenshots.** Every submission must include at least three PNG/WebP/JPEG images under `screenshots/` that show the theme in real UI (not a solid color swatch). Suggested set:
   - Home / catalog
   - Player (solo or watch party)
   - Settings / chrome (dock, top bar, or modal)
4. **English only** for `pack.json` fields, screenshot captions, README, and PR description.
5. Prefer token overrides on `:root` (`--ox-*`). Avoid hard-coding one-off colors that break plugins/TV.

## Pack layout

Copy the template:

```text
themes/catalog/<your-id>/
  pack.json          # marketplace metadata
  styles.css         # theme CSS (:root tokens + optional rules)
  README.md          # short English description
  screenshots/
    01-home.png
    02-player.png
    03-settings.png
    …                # optional extras
```

### `pack.json`

```json
{
  "format": "oxidesync-theme",
  "version": 1,
  "id": "your-theme-id",
  "name": "Your Theme",
  "themeVersion": "1.0.0",
  "description": "One or two English sentences about the look.",
  "author": "your-github-username",
  "license": "MIT",
  "preview": {
    "bg": "#02040a",
    "surface": "#070b14",
    "accent": "#0891b2",
    "text": "#f0f9ff"
  },
  "screenshots": [
    {
      "file": "screenshots/01-home.png",
      "caption": "Home catalog"
    },
    {
      "file": "screenshots/02-player.png",
      "caption": "Player chrome"
    },
    {
      "file": "screenshots/03-settings.png",
      "caption": "Settings"
    }
  ]
}
```

**Required:** `id`, `name`, `themeVersion`, `description`, `author`, `preview`, and **`screenshots` with at least 3 entries** whose `file` paths exist in the pack.

IDs: lowercase kebab-case, unique vs `themes/registry.json`.

## How to submit

1. Fork [WonderWeasel01/oxidesync](https://github.com/WonderWeasel01/oxidesync).
2. Copy `themes/catalog/example-theme/` → `themes/catalog/<your-id>/`.
3. Replace `styles.css`, fill in `pack.json`, and add **≥3 real screenshots**.
4. Add the same theme entry to `themes/registry.json` (screenshot paths + preview).
5. Register the CSS in `frontend/lib/themeMarketplace.ts` (`BUNDLED_THEMES`) so the desktop/TV apps ship it.
6. Open a PR with:
   - Theme name / id
   - Desktop vs TV testing notes
   - Confirmation that screenshots are original captures of Oxidesync with your theme
7. After merge (and release if needed), users can pick it under **Settings → Themes**.

## Review checklist (maintainers)

- [ ] `pack.json` `format` is `oxidesync-theme`
- [ ] ≥3 screenshots, files exist, captions in English
- [ ] `styles.css` is safe (no remote `@import` of untrusted hosts, no tracking)
- [ ] Registry + `BUNDLED_THEMES` stay in sync
- [ ] Preview swatch colors match the CSS tokens

## Security

- Screenshots and CSS must be authored by you (or clearly licensed).
- Do not embed remote scripts or `url()` calls to untrusted hosts.
- Broken or malicious themes will be removed from the registry.
