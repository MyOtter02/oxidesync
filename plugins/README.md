<h1 align="center">
  <img src="../assets/icon.png" alt="" width="56" style="vertical-align: middle;">&nbsp;
  Oxidesync plugins
</h1>

<p align="center">
  <strong>Optional stream extensions for the catalog library.<br>
  Authors publish in their own repos — Oxidesync does not ship third-party plugin code.</strong>
</p>

<p align="center">
  <a href="guides/01-quick-start.md"><img src="https://img.shields.io/badge/New_here%3F_Start-Quick_Start-blue?style=for-the-badge" alt="Quick Start"></a>
  <a href="guides/CONTRIBUTING.md"><img src="https://img.shields.io/badge/Publish-Own_repo-ff69b4?style=for-the-badge" alt="Publish"></a>
  <a href="community.json"><img src="https://img.shields.io/badge/Community-Links-green?style=for-the-badge" alt="Community"></a>
</p>

<p align="center"><strong>Guides are English only.</strong></p>

---

## New developer? Start here

1. **Copy + upload guide** → **[CONTRIBUTING](./guides/CONTRIBUTING.md)**  
   - How to **download / copy** `example-declarative`  
   - How to **upload** to your own public GitHub repo (git or GitHub Desktop)  
2. **Full beginner walkthrough** → **[Quick start](./guides/01-quick-start.md)**  
   - Edit `plugin.json`, raw install URL, test in the app, optional community link  

**Short version:**

```bash
# 1) Copy template out of Oxidesync
cp -R plugins/catalog/example-declarative ~/my-oxidesync-plugin
cd ~/my-oxidesync-plugin

# 2) Upload to YOUR public GitHub repo (after creating it on github.com/new)
git init && git add . && git commit -m "Initial plugin"
git branch -M main
git remote add origin https://github.com/YOUR_USER/my-oxidesync-plugin.git
git push -u origin main
```

Then install with:

```text
https://raw.githubusercontent.com/YOUR_USER/my-oxidesync-plugin/main/plugin.json
```

in **Settings → Extensions**.

---

## How it works

Oxidesync is a **catalog / list library** by default. Streaming unlocks when a user installs a **third-party** plugin under **Settings → Extensions** — at their own risk.

| Role | Responsibility |
|------|----------------|
| Oxidesync | Plugin API + install UI |
| You (author) | Your repo, license, updates |
| User | Install + accept third-party warning |

Community directory entries in [`community.json`](./community.json) are **links only**, not an endorsement.

---

## Guides

| Guide | Contents |
|-------|----------|
| [Quick start (beginner)](./guides/01-quick-start.md) | **Start here** — repo copy to install |
| [CONTRIBUTING](./guides/CONTRIBUTING.md) | Publishing rules |
| [Surfaces](./guides/02-surfaces.md) | Play, TV proxy, watch room checklist |
| [Declarative plugin](./guides/03-declarative-plugin.md) | `plugin.json` fields |
| [Play button](./guides/04-play-button.md) | Library Play surface |
| [TV proxy](./guides/05-tv-proxy.md) | Core proxy + your stream |
| [Watch room](./guides/06-watch-room.md) | Catalog / party-share |
| [Modules](./guides/07-builtin.md) | Custom players stay outside Oxidesync |
| [Sandbox](./guides/08-sandbox.md) | Permissions and isolation |

---

## Folders

| Path | Role |
|------|------|
| [`guides/`](./guides/) | Step-by-step docs |
| [`catalog/example-declarative/`](./catalog/example-declarative/) | Template to copy into **your** repo |
| [`community.json`](./community.json) | Optional community **links** |
| [`registry.json`](./registry.json) | Empty shipped catalog (no bundled stream plugins) |

---

## Important

- **TV proxy host is core** (the app). Plugins supply stream URL / resolve.  
- **`capabilities` is a checklist** — only surfaces you support.  
- **Users install plugins themselves** and acknowledge third-party risk.  
- **No plugin source in Oxidesync builds.** Authors publish elsewhere.  
- PRs that add plugin *code* here will be closed; link-only updates to `community.json` are welcome.  
