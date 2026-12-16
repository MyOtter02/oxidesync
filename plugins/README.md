<h1 align="center">
  <img src="../assets/icon.png" alt="" width="56" style="vertical-align: middle;">&nbsp;
  Oxidesync plugins
</h1>

<p align="center">
  <strong>Optional stream extensions for the catalog library.<br>
  Reviewed plugins only — no sideloading.</strong>
</p>

<p align="center">
  <a href="guides/01-quick-start.md"><img src="https://img.shields.io/badge/Quick_Start-10_min-blue?style=for-the-badge" alt="Quick Start"></a>
  <a href="guides/CONTRIBUTING.md"><img src="https://img.shields.io/badge/Contribute-PR-ff69b4?style=for-the-badge" alt="Contribute"></a>
  <a href="registry.json"><img src="https://img.shields.io/badge/Registry-JSON-green?style=for-the-badge" alt="Registry"></a>
</p>

<p align="center"><strong>Guides and plugin submissions are English only.</strong></p>

Oxidesync is a **catalog / list library** by default. Streaming unlocks when users enable a reviewed plugin under **Settings → Extensions**.

---

## 📖 Guides

| Guide | Contents |
|-------|----------|
| [Quick start](./guides/01-quick-start.md) | First declarative plugin in ~10 minutes |
| [Surfaces](./guides/02-surfaces.md) | Play, TV proxy, watch room checklist |
| [Declarative plugin](./guides/03-declarative-plugin.md) | `plugin.json`, templates, registry |
| [Play button](./guides/04-play-button.md) | Library Play surface |
| [TV proxy](./guides/05-tv-proxy.md) | Core proxy + your stream |
| [Watch room](./guides/06-watch-room.md) | Catalog / party-share |
| [Builtin plugins](./guides/07-builtin.md) | Custom player when templates are not enough |
| [CONTRIBUTING](./guides/CONTRIBUTING.md) | PR rules, review, security |

---

## 📂 Folders

| Path | Role |
|------|------|
| [`registry.json`](./registry.json) | Official list the app fetches |
| [`guides/`](./guides/) | All contributor guides (English only) |
| [`catalog/<plugin-id>/`](./catalog/) | Reviewed plugins + the declarative template |
| [`catalog/example-declarative/`](./catalog/example-declarative/) | Copy as a template (not in the registry) |

---

## ✅ Important

- **TV proxy host is core** (the app). Plugins supply stream URL / resolve.
- **`capabilities` is a checklist:** only `play` / `tv-proxy` / `party-share` / `series-next` you support. Omit the rest.
- **No sideloading.** Only plugins merged after review.
- **Pull requests, `plugin.json`, and guide text must be in English.**
