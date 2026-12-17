<h1 align="center">
  <img src="../assets/icon.png" alt="" width="56" style="vertical-align: middle;">&nbsp;
  Oxidesync plugins
</h1>

<p align="center">
  <strong>Optional stream extensions for the catalog library.<br>
  Authors PR a declarative <code>plugin.json</code> under <code>plugins/catalog/&lt;id&gt;/</code>.</strong>
</p>

<p align="center">
  <a href="guides/01-quick-start.md"><img src="https://img.shields.io/badge/New_here%3F_Start-Quick_Start-blue?style=for-the-badge" alt="Quick Start"></a>
  <a href="guides/CONTRIBUTING.md"><img src="https://img.shields.io/badge/Publish-Catalog_PR-ff69b4?style=for-the-badge" alt="Publish"></a>
  <a href="catalog"><img src="https://img.shields.io/badge/Community-Catalog-green?style=for-the-badge" alt="Catalog"></a>
</p>

<p align="center"><strong>Guides are English only.</strong></p>

---

## New developer? Start here

1. **[CONTRIBUTING](./guides/CONTRIBUTING.md)** — fork, add catalog plugin, PR  
2. **[Quick start](./guides/01-quick-start.md)** — beginner walkthrough  

**Short version:**

```bash
git clone https://github.com/WonderWeasel01/oxidesync.git
cd oxidesync
cp -R plugins/catalog/example-declarative plugins/catalog/my-stream
# edit plugins/catalog/my-stream/plugin.json (id, resolve URLs, icon, headerBg)
git checkout -b add-my-stream
git add plugins/catalog/my-stream
git commit -s -m "Add my-stream community plugin"
# open a PR — Marketplace picks it up from catalog/*/plugin.json
```

After merge, users enable it in **Settings → Extensions**.

---

## How it works

Oxidesync is a **catalog / list library** by default. Streaming unlocks when a user installs a **community** plugin under **Settings → Extensions** — at their own risk.

| Role | Responsibility |
|------|----------------|
| Oxidesync | Plugin API + install UI + Marketplace index |
| You (author) | One `plugins/catalog/<id>/plugin.json` via PR |
| User | Install + accept third-party warning |

Marketplace reads every `plugins/catalog/<id>/plugin.json` (templates like `example-*` are skipped). There is **no separate** `community.json` link file — the plugin file is the listing.

---

## Guides

| Guide | Contents |
|-------|----------|
| [Quick start (beginner)](./guides/01-quick-start.md) | **Start here** |
| [CONTRIBUTING](./guides/CONTRIBUTING.md) | PR rules |
| [Surfaces](./guides/02-surfaces.md) | Play, TV proxy, watch room checklist |
| [Declarative plugin](./guides/03-declarative-plugin.md) | `plugin.json` fields |
| [Play button](./guides/04-play-button.md) | Library Play surface |
| [TV proxy](./guides/05-tv-proxy.md) | Core proxy + your stream |
| [Watch room](./guides/06-watch-room.md) | Catalog / party-share |
| [Modules](./guides/07-builtin.md) | Custom JS modules stay out of community PRs |
| [Sandbox](./guides/08-sandbox.md) | Permissions and isolation |

---

## Folders

| Path | Role |
|------|------|
| [`guides/`](./guides/) | Step-by-step docs |
| [`catalog/example-declarative/`](./catalog/example-declarative/) | Template (`template: true` — not listed) |
| [`catalog/<id>/plugin.json`](./catalog/) | Community plugins (Marketplace source) |
| [`marketplace.json`](./marketplace.json) | Generated index (do not edit by hand) |
| [`registry.json`](./registry.json) | Builtin/module registry (usually empty) |

---

## Important

- **TV proxy host is core** (the app). Plugins supply stream URL / resolve.  
- **`capabilities` is a checklist** — only surfaces you support.  
- **Users install plugins themselves** and acknowledge third-party risk.  
- **Prefer declarative** Marketplace plugins: `resolve.movie` + `resolve.tv`.  
- **If a plugin needs `module/` to work**, also edit `frontend/lib/plugins/moduleLoaders.ts` and `plugin-modules.d.ts` — see [guides/07-builtin.md](./guides/07-builtin.md).  
- Run `node scripts/sync-marketplace.mjs` after adding a catalog plugin (also runs from Next config).  
