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

<p align="center">
  <a href="./guides/CONTRIBUTING.md#1-download-clean-install"><img src="https://img.shields.io/badge/1-Download-0A84FF?style=for-the-badge" alt="Download"></a>
  <a href="./guides/CONTRIBUTING.md#2-upload--send-in-publish-on-github"><img src="https://img.shields.io/badge/2-Upload-ff69b4?style=for-the-badge" alt="Upload"></a>
  <a href="./guides/CONTRIBUTING.md#3-test-locally-does-it-work"><img src="https://img.shields.io/badge/3-Test_locally-22c55e?style=for-the-badge" alt="Test"></a>
  <a href="./guides/CONTRIBUTING.md#faq"><img src="https://img.shields.io/badge/FAQ-111827?style=for-the-badge" alt="FAQ"></a>
  <a href="./guides/CONTRIBUTING.md#4-need-help"><img src="https://img.shields.io/badge/Need_help-f59e0b?style=for-the-badge" alt="Help"></a>
</p>

1. **[CONTRIBUTING](./guides/CONTRIBUTING.md)** — clean `git clone`, upload, local test commands, FAQ  
2. **[Quick start](./guides/01-quick-start.md)** — full beginner walkthrough  

**Short version (always clean install):**

```bash
git clone https://github.com/WonderWeasel01/oxidesync.git
cd oxidesync
cp -R plugins/catalog/example-declarative ~/my-oxidesync-plugin
cd ~/my-oxidesync-plugin

# Create a PUBLIC repo on github.com/new, then:
git init && git add . && git commit -m "Initial plugin"
git branch -M main
git remote add origin https://github.com/YOUR_USER/my-oxidesync-plugin.git
git push -u origin main
```

Install in **Settings → Extensions** with:

```text
https://raw.githubusercontent.com/YOUR_USER/my-oxidesync-plugin/main/plugin.json
```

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
