# Example Theme (template)

Copy this folder to `themes/catalog/<your-id>/`, then:

1. Edit `pack.json` (`id`, name, author, preview).
2. Replace `styles.css` with your tokens.
3. Replace the three placeholder SVGs in `screenshots/` with **real captures** (PNG/WebP/JPEG). Marketplace PRs need **at least 3** screenshots.
4. Add the theme to `themes/registry.json` and `frontend/lib/themeMarketplace.ts`.
5. Open a PR — see [CONTRIBUTING](../../guides/CONTRIBUTING.md).

Do **not** list `example-theme` in `registry.json`.
