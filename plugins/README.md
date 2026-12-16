<h1 align="center">
  <img src="../assets/icon.png" alt="" width="56" style="vertical-align: middle;">&nbsp;
  Oxidesync plugins
</h1>

<p align="center">
  <strong>Optional stream extensions for the catalog library.<br>
  Authors publish in their own repos — Oxidesync does not ship third-party plugin code.</strong>
</p>

<p align="center">
  <a href="guides/01-quick-start.md"><img src="https://img.shields.io/badge/Quick_Start-10_min-blue?style=for-the-badge" alt="Quick Start"></a>
  <a href="guides/CONTRIBUTING.md"><img src="https://img.shields.io/badge/Publish-Own_repo-ff69b4?style=for-the-badge" alt="Publish"></a>
  <a href="community.json"><img src="https://img.shields.io/badge/Community-Links-green?style=for-the-badge" alt="Community"></a>
</p>

<p align="center"><strong>Guides are English only.</strong></p>

Oxidesync is a **catalog / list library** by default. Streaming unlocks when a user installs a **third-party** plugin under **Settings → Extensions** — at their own risk.

Oxidesync defines the **API**. Plugin authors own their code, license, and updates. The in-app list of community entries is **links only**, not an endorsement.

---

## Guides

| Guide | Contents |
|-------|----------|
| [Quick start](./guides/01-quick-start.md) | Declarative plugin in your own repo |
| [Surfaces](./guides/02-surfaces.md) | Play, TV proxy, watch room checklist |
| [Declarative plugin](./guides/03-declarative-plugin.md) | `plugin.json` + templates |
| [Play button](./guides/04-play-button.md) | Library Play surface |
| [TV proxy](./guides/05-tv-proxy.md) | Core proxy + your stream |
| [Watch room](./guides/06-watch-room.md) | Catalog / party-share |
| [Modules](./guides/07-builtin.md) | Custom players stay outside Oxidesync |
| [Sandbox](./guides/08-sandbox.md) | Permissions and isolation |
| [CONTRIBUTING](./guides/CONTRIBUTING.md) | Publish + community links |

---

## Folders

| Path | Role |
|------|------|
| [`community.json`](./community.json) | Optional **community links** directory (not endorsement) |
| [`registry.json`](./registry.json) | Empty shipped catalog (no bundled stream plugins) |
| [`guides/`](./guides/) | API + publish guides |
| [`catalog/example-declarative/`](./catalog/example-declarative/) | Template to copy into **your** repo |

---

## Important

- **TV proxy host is core** (the app). Plugins supply stream URL / resolve.
- **`capabilities` is a checklist** — only surfaces you support.
- **Users install plugins themselves** and acknowledge third-party risk.
- **No plugin source in Oxidesync builds.** Authors publish elsewhere.
- **Pull requests** to this repo for plugin *code* will be closed; link-only updates to `community.json` are welcome.
