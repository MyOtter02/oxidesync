**Guides: English only.**

# Quick start: make your first plugin (beginner)

This guide assumes you are new. Follow every step in order.

**Goal:** publish a small plugin in **your own GitHub repository**, then install it in Oxidesync with a URL.

Oxidesync will **not** merge your plugin source into this project. You own the code. Users install it themselves and see a third-party warning.

<p align="center">
  <a href="./CONTRIBUTING.md#1-download-clean-install"><img src="https://img.shields.io/badge/1-Download-0A84FF?style=for-the-badge" alt="Download"></a>
  <a href="./CONTRIBUTING.md#2-upload--send-in-publish-on-github"><img src="https://img.shields.io/badge/2-Upload-ff69b4?style=for-the-badge" alt="Upload"></a>
  <a href="./CONTRIBUTING.md#3-test-locally-does-it-work"><img src="https://img.shields.io/badge/3-Test-22c55e?style=for-the-badge" alt="Test"></a>
  <a href="./CONTRIBUTING.md#faq"><img src="https://img.shields.io/badge/FAQ-111827?style=for-the-badge" alt="FAQ"></a>
  <a href="./CONTRIBUTING.md#4-need-help"><img src="https://img.shields.io/badge/Need_help-f59e0b?style=for-the-badge" alt="Help"></a>
</p>

More detail (copy commands, upload, local test, FAQ): **[CONTRIBUTING.md](./CONTRIBUTING.md)**.

---

## What you need

1. A terminal (macOS Terminal, Windows Terminal, etc.)
2. [Git](https://git-scm.com/) — check with `git --version`
3. A free [GitHub](https://github.com/) account
4. Node.js 22+ if you will **run Oxidesync locally** to test

---

## Step 1 — Clean download (always clone fresh)

```bash
git clone https://github.com/WonderWeasel01/oxidesync.git
cd oxidesync
cp -R plugins/catalog/example-declarative ~/my-oxidesync-plugin
cd ~/my-oxidesync-plugin
ls
```

**Windows PowerShell:**

```powershell
git clone https://github.com/WonderWeasel01/oxidesync.git
cd oxidesync
Copy-Item -Recurse plugins\catalog\example-declarative $HOME\my-oxidesync-plugin
cd $HOME\my-oxidesync-plugin
dir
```

Keep the `oxidesync` clone for local testing later. Your plugin lives only in `~/my-oxidesync-plugin`.

---

## Step 2 — Create a public GitHub repo and upload

1. Open [https://github.com/new](https://github.com/new)  
2. Name: e.g. `my-oxidesync-plugin`  
3. **Public**  
4. Do not add a README in the UI  
5. Create repository  

```bash
cd ~/my-oxidesync-plugin
git init
git add .
git commit -m "Initial Oxidesync plugin template"
git branch -M main
git remote add origin https://github.com/YOUR_GITHUB_USERNAME/my-oxidesync-plugin.git
git push -u origin main
```

Replace `YOUR_GITHUB_USERNAME` with your username.

---

## Step 3 — Branding + `plugin.json`

Replace `icon.svg` / `header.svg`, push them, then edit `plugin.json`:

```json
{
  "id": "my-stream",
  "name": "My Stream",
  "version": "1.0.0",
  "description": "Stream movies and series via My Stream embeds.",
  "author": "YOUR_GITHUB_USERNAME",
  "icon": "https://raw.githubusercontent.com/YOUR_GITHUB_USERNAME/my-oxidesync-plugin/main/icon.svg",
  "headerBg": "https://raw.githubusercontent.com/YOUR_GITHUB_USERNAME/my-oxidesync-plugin/main/header.svg",
  "homepage": "https://example.com",
  "repository": "https://github.com/YOUR_GITHUB_USERNAME/my-oxidesync-plugin",
  "license": "MIT",
  "capabilities": ["play", "tv-proxy", "party-share"],
  "permissions": ["resolve-https", "embed-frame"],
  "resolve": {
    "movie": "https://example.com/embed/movie/{id}",
    "tv": "https://example.com/embed/tv/{id}/{season}/{episode}"
  }
}
```

```bash
git add plugin.json icon.svg header.svg
git commit -m "Configure plugin manifest"
git push
```

| Token | Meaning |
|-------|---------|
| `{id}` | TMDB id |
| `{season}` | Season (default 1) |
| `{episode}` | Episode (default 1) |
| `{media}` | `movie` or `tv` |

Capabilities: see [Surfaces](./02-surfaces.md). Start with `["play"]` if unsure.

---

## Step 4 — Test locally

### Validate JSON

```bash
cd ~/my-oxidesync-plugin
python3 -m json.tool plugin.json > /dev/null && echo "JSON OK"
```

### Check raw URL

```text
https://raw.githubusercontent.com/YOUR_GITHUB_USERNAME/my-oxidesync-plugin/main/plugin.json
```

Must open as JSON in a browser.

### Run Oxidesync (from the clean clone)

```bash
cd ~/oxidesync/frontend
cp .env.local.example .env.local   # add TMDB key if needed
npm install
npm run dev
```

Or desktop:

```bash
cd ~/oxidesync/tauri
npm install
npm run dev
```

### Install in the app

After your link is in `community.json`: **Settings → Extensions** → Install from Marketplace → accept third-party warning → test **Play**.

Full test checklist: [CONTRIBUTING — Test locally](./CONTRIBUTING.md#3-test-locally-does-it-work).

---

## Step 5 — (Optional) Community link

PR **link only** into [`../community.json`](../community.json) — not your source. See [CONTRIBUTING](./CONTRIBUTING.md#optional-community-link-send-in-a-link-not-code).

---

## Common mistakes

| Mistake | Fix |
|---------|-----|
| Old folder on disk | Always **fresh** `git clone` |
| Private repo | Make it **public** |
| `icon`: `icon.svg` | Use full `raw.githubusercontent.com` HTTPS URL |
| Raw URL 404 | Check username, repo, `main`, and `git push` |

---

## Next

| Guide | When |
|-------|------|
| [CONTRIBUTING](./CONTRIBUTING.md) | Download, upload, test, **FAQ**, help buttons |
| [Surfaces](./02-surfaces.md) | Choosing capabilities |
| [Declarative](./03-declarative-plugin.md) | All fields |
| [Sandbox](./08-sandbox.md) | Permissions |
