# Styling Oxidesync

Oxidesync is open source. You can restyle the **whole UI** the same way the project does: CSS classes, design tokens, and components.

## In the app (local override)

**Settings → Themes** has Desktop and TV tabs so each surface can use a different marketplace theme or custom CSS (saved in `localStorage`).

**Download zip / Upload zip** shares a pack with `styles.css` + `pack.json` (plain `.css` uploads work too). That is for personal use.

## Marketplace (GitHub PR)

Official themes ship from [`themes/`](../themes/README.md) after review — same idea as plugins:

1. Fork the repo
2. Copy [`themes/catalog/example-theme/`](../themes/catalog/example-theme/)
3. Add `styles.css` + **at least 3 screenshots**
4. Update [`themes/registry.json`](../themes/registry.json) and `frontend/lib/themeMarketplace.ts`
5. Open a PR — maintainers accept or request changes

Full rules: [`themes/guides/CONTRIBUTING.md`](../themes/guides/CONTRIBUTING.md).

Use any selector from the codebase:

- Design tokens: `--ox-*` on `:root` (see `app/globals.css`)
- Layout sizes: `--ox-hero-min-h`, `--ox-card-w`, `--ox-title-panel-max`, `--ox-player-radius`, …
- Navbar: `--ox-nav-layout: sidebar` + `--ox-sidebar-w` (left dock instead of bottom)
- Library: `.solo-*` (shell, hero, cards, dock, settings, title modal, player, …)
- Watch party: `.cyber-*` (windows, buttons, panels, page chrome)
- Stable hooks: `[data-oxide="play"]`, `share-party`, `play-tv`, `settings`, …

That is not a limited “theme picker”. Themes can restyle the whole app (colors, sizes, modals, player) with the same stylesheet surface as shipping CSS.

## In source (permanent)

Fork / edit:

| Path | Role |
|------|------|
| [`app/globals.css`](./app/globals.css) | Almost all visual rules |
| [`tailwind.config.ts`](./tailwind.config.ts) | Maps `--ox-*` into Tailwind (`bg-surface`, `text-accent`, …) |
| [`components/`](./components/) | Markup + class names / `data-oxide` hooks |
| [`../themes/`](../themes/) | Marketplace catalog, registry, PR template |

Repo: [WonderWeasel01/oxidesync](https://github.com/WonderWeasel01/oxidesync)
