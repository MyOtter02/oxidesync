**English only for guides and `plugin.json` text.**

# Contributing plugins

Want streaming in Oxidesync? You publish a plugin in **your own GitHub repo**.  
Oxidesync only defines the API. **Your code stays yours.**

<p align="center">
  <a href="#1-download-clean-install"><img src="https://img.shields.io/badge/1-Download_clean_install-0A84FF?style=for-the-badge" alt="Download"></a>
  <a href="#2-upload--send-in-publish-on-github"><img src="https://img.shields.io/badge/2-Upload_/_Send_in-ff69b4?style=for-the-badge" alt="Upload"></a>
  <a href="#3-test-locally-does-it-work"><img src="https://img.shields.io/badge/3-Test_locally-22c55e?style=for-the-badge" alt="Test"></a>
  <a href="#4-need-help"><img src="https://img.shields.io/badge/4-Need_help-f59e0b?style=for-the-badge" alt="Help"></a>
  <a href="#faq"><img src="https://img.shields.io/badge/FAQ-111827?style=for-the-badge" alt="FAQ"></a>
</p>

<p align="center">
  <a href="./01-quick-start.md"><img src="https://img.shields.io/badge/Full_beginner_walkthrough-Quick_Start-blue?style=for-the-badge" alt="Quick Start"></a>
  <a href="../community.json"><img src="https://img.shields.io/badge/Community-Links_only-green?style=for-the-badge" alt="Community"></a>
  <a href="https://github.com/WonderWeasel01/oxidesync/issues/new"><img src="https://img.shields.io/badge/Ask-GitHub_Issue-6b7280?style=for-the-badge" alt="Issues"></a>
</p>

---

## New developer path

| Step | What you do |
|------|-------------|
| **1. Download** | Fresh `git clone` of Oxidesync, then copy the template out |
| **2. Upload / Send in** | Create **your** public GitHub repo and `git push` |
| **3. Test locally** | Validate JSON, run Oxidesync, install via raw URL |
| **4. (Optional)** | PR a **link only** into `community.json` |

Do **not** merge plugin source back into Oxidesync.

---

## 1. Download (clean install)

Always start from a **fresh clone** so the template matches the latest API.

<p align="center">
  <a href="https://github.com/WonderWeasel01/oxidesync"><img src="https://img.shields.io/badge/Open-Oxidesync_repo-0A84FF?style=for-the-badge" alt="Repo"></a>
  <a href="#1-download-clean-install"><img src="https://img.shields.io/badge/Copy-example--declarative-3b82f6?style=for-the-badge" alt="Copy"></a>
</p>

### Commands (macOS / Linux)

```bash
# Fresh Oxidesync (clean install)
git clone https://github.com/WonderWeasel01/oxidesync.git
cd oxidesync

# Copy the template into YOUR plugin folder (outside the clone)
cp -R plugins/catalog/example-declarative ~/my-oxidesync-plugin
cd ~/my-oxidesync-plugin
ls
```

### Commands (Windows PowerShell)

```powershell
git clone https://github.com/WonderWeasel01/oxidesync.git
cd oxidesync
Copy-Item -Recurse plugins\catalog\example-declarative $HOME\my-oxidesync-plugin
cd $HOME\my-oxidesync-plugin
dir
```

You should see: `plugin.json`, `icon.svg`, `header.svg`, `README.md`.

Keep the `oxidesync` clone for **local testing** (section 3). Your plugin project is only `~/my-oxidesync-plugin`.

| File | Purpose |
|------|---------|
| `plugin.json` | Manifest Oxidesync installs |
| `icon.svg` | Square logo |
| `headerBg` / `header.svg` | Wide banner |
| `README.md` | Notes in **your** repo |

---

## 2. Upload / Send in (publish on GitHub)

Oxidesync loads plugins from a **public** raw URL on GitHub.

<p align="center">
  <a href="https://github.com/new"><img src="https://img.shields.io/badge/Create-Public_repo-ff69b4?style=for-the-badge" alt="New repo"></a>
  <a href="https://desktop.github.com/"><img src="https://img.shields.io/badge/Optional-GitHub_Desktop-6e40c9?style=for-the-badge" alt="Desktop"></a>
</p>

### Create the repo on GitHub

1. Open [github.com/new](https://github.com/new)  
2. Name: e.g. `my-oxidesync-plugin`  
3. Visibility: **Public**  
4. Do **not** add a README in the UI  
5. Create repository  

### Upload with git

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

### Check the raw install URL

```text
https://raw.githubusercontent.com/YOUR_GITHUB_USERNAME/my-oxidesync-plugin/main/plugin.json
```

Paste that in a browser — you must see **JSON text**, not a 404 or the GitHub HTML page.

### Update later (re-upload)

```bash
cd ~/my-oxidesync-plugin
# edit plugin.json / icons …
git add .
git commit -m "Update plugin"
git push
```

Bump `"version"` in `plugin.json` when you ship a real change (`1.0.0` → `1.0.1`).

### Edit `plugin.json` before users install

Set your `id`, `resolve` URLs, HTTPS `icon` / `headerBg`, and `capabilities`.  
Full field guide: **[Quick start](./01-quick-start.md)**.

---

## 3. Test locally (does it work?)

<p align="center">
  <a href="#a-validate-pluginjson"><img src="https://img.shields.io/badge/A-Validate_JSON-22c55e?style=for-the-badge" alt="Validate"></a>
  <a href="#b-run-oxidesync-locally"><img src="https://img.shields.io/badge/B-Run_Oxidesync-16a34a?style=for-the-badge" alt="Run"></a>
  <a href="#c-install-your-plugin-in-the-app"><img src="https://img.shields.io/badge/C-Install_in_app-15803d?style=for-the-badge" alt="Install"></a>
</p>

Installs need a **public GitHub raw URL**, so push (section 2) before the in-app install step.

### A) Validate `plugin.json`

```bash
cd ~/my-oxidesync-plugin

# Must print the JSON with no errors
python3 -m json.tool plugin.json > /dev/null && echo "JSON OK"

# Or with Node
node -e "JSON.parse(require('fs').readFileSync('plugin.json','utf8')); console.log('JSON OK')"
```

Quick URL smoke test (replace the sample id if you want):

```bash
# Example: expand your movie template mentally / with sed
node -e "
const p=require('./plugin.json');
const id='550';
console.log(p.resolve.movie.replaceAll('{id}', id));
console.log(p.resolve.tv.replaceAll('{id}', id).replaceAll('{season}','1').replaceAll('{episode}','1'));
"
```

Open those printed URLs in a browser — the embed page should load.

### B) Run Oxidesync locally

Use the **fresh clone** from step 1 (not your plugin folder).

```bash
cd ~/oxidesync   # or wherever you cloned

# Frontend only (browser)
cd frontend
cp .env.local.example .env.local   # if needed — add TMDB key
npm install
npm run dev
# open http://127.0.0.1:3000
```

Or desktop shell (from repo root / `tauri`):

```bash
cd ~/oxidesync/tauri
npm install
npm run dev
```

You need a TMDB API key for the catalog (see root README / `webos/data/config.example.json`).

### C) Install your plugin in the app

1. Open Oxidesync (local `npm run dev` or installed app)  
2. **Settings → Extensions**  
3. Paste:

```text
https://raw.githubusercontent.com/YOUR_GITHUB_USERNAME/my-oxidesync-plugin/main/plugin.json
```

4. Accept the third-party warning → **Install** / **Enable**  
5. Open a title → **Play** (and TV / party if you declared those capabilities)

### Checklist

| Check | Pass? |
|-------|--------|
| Raw `plugin.json` URL opens as JSON | ☐ |
| `icon` + `headerBg` HTTPS raw URLs load | ☐ |
| Plugin appears under Extensions | ☐ |
| Play works for a known TMDB title | ☐ |
| Only declared `capabilities` show up | ☐ |

---

## 4. Need help?

<p align="center">
  <a href="./01-quick-start.md"><img src="https://img.shields.io/badge/Guide-Quick_Start-blue?style=for-the-badge" alt="Quick Start"></a>
  <a href="./02-surfaces.md"><img src="https://img.shields.io/badge/Guide-Surfaces-3b82f6?style=for-the-badge" alt="Surfaces"></a>
  <a href="./03-declarative-plugin.md"><img src="https://img.shields.io/badge/Guide-plugin.json-6366f1?style=for-the-badge" alt="Declarative"></a>
  <a href="./08-sandbox.md"><img src="https://img.shields.io/badge/Guide-Sandbox-8b5cf6?style=for-the-badge" alt="Sandbox"></a>
  <a href="https://github.com/WonderWeasel01/oxidesync/issues/new"><img src="https://img.shields.io/badge/Help-Open_an_Issue-f59e0b?style=for-the-badge" alt="Issue"></a>
</p>

| I need… | Go here |
|---------|---------|
| Step-by-step from zero | [Quick start](./01-quick-start.md) |
| Which `capabilities` to set | [Surfaces](./02-surfaces.md) |
| Every `plugin.json` field | [Declarative](./03-declarative-plugin.md) |
| Permissions / safety | [Sandbox](./08-sandbox.md) |
| App / docs bug (not your provider) | [GitHub Issues](https://github.com/WonderWeasel01/oxidesync/issues/new) |

Oxidesync maintainers do **not** support third-party provider websites — only the plugin API and install flow.

---

## Optional: community link (Send in a link, not code)

<p align="center">
  <a href="../community.json"><img src="https://img.shields.io/badge/Edit-community.json-green?style=for-the-badge" alt="community.json"></a>
  <a href="https://github.com/WonderWeasel01/oxidesync/fork"><img src="https://img.shields.io/badge/Fork-Oxidesync-22c55e?style=for-the-badge" alt="Fork"></a>
</p>

1. Fork Oxidesync  
2. Add one object under `listings` in [`../community.json`](../community.json)  
3. PR with: `git commit -s -m "Add my-stream community link"`  

Links only — **not** an endorsement. Users may vote / see install counts **on their device**.

---

## How the model works

1. **Oxidesync** = catalog + plugin API  
2. **You** = public repo with `plugin.json`  
3. **Users** = install from raw URL (third-party warning)  
4. **Optional** = community **link** PR  

---

## Prefer declarative plugins

No custom JS inside Oxidesync — URL templates only.

```json
{
  "id": "example-stream",
  "name": "Example Stream",
  "version": "1.0.0",
  "description": "Optional stream provider extension.",
  "author": "your-github-username",
  "icon": "https://raw.githubusercontent.com/you/your-plugin/main/icon.svg",
  "headerBg": "https://raw.githubusercontent.com/you/your-plugin/main/header.svg",
  "homepage": "https://example.com",
  "repository": "https://github.com/you/your-plugin",
  "license": "MIT",
  "capabilities": ["play", "tv-proxy", "party-share"],
  "permissions": ["resolve-https", "embed-frame"],
  "resolve": {
    "movie": "https://example.com/embed/movie/{id}",
    "tv": "https://example.com/embed/tv/{id}/{season}/{episode}"
  }
}
```

Placeholders: `{id}`, `{season}`, `{episode}`, `{media}`.

---

## What not to do

- Do **not** PR stream modules into `plugins/catalog/<id>/`  
- Do **not** use a **private** GitHub repo  
- Do **not** claim the plugin is “official Oxidesync”  
- Do **not** skip the third-party warning for users  

---

## FAQ

### Why a fresh `git clone` every time?

So you always get the current `example-declarative` template and docs. Old copies on disk may be outdated.

### Can I install from a file on my disk?

No. Marketplace installs pull your **HTTPS** `manifestUrl` from `community.json` (`raw.githubusercontent.com` / `github.com` only). Push a public repo, then PR the link.

### My raw URL is 404

- Repo must be **public**  
- Branch is usually `main`  
- Path must be exactly `.../main/plugin.json`  
- You must have `git push`’d  

### JSON OK but Install fails in the app

- `icon` and `headerBg` must be full HTTPS raw URLs (not `icon.svg`)  
- `resolve.movie` and `resolve.tv` are required for community installs  
- `id` must be unique on that device  

### Play does nothing / black embed

- Your `resolve` host may block iframes or need extra cookies  
- Test the expanded URL in a normal browser first  
- Declarative plugins cannot run custom JS — see [Modules](./07-builtin.md) if you need a custom player (stays in **your** project)

### Do I need `tv-proxy` / `party-share`?

Only if those features work. Start with `"capabilities": ["play"]` and add more later. See [Surfaces](./02-surfaces.md).

### How do votes and “installs” work?

They are stored **on the user’s device/profile** for sorting. They are **not** a global Oxidesync ranking or endorsement.

### Can I send my plugin source into this repo?

No. Only optional **links** in `community.json`. Source stays in **your** repo.

### I want to fix the Oxidesync app itself

That is core contribution — see root [CONTRIBUTING.md](../../CONTRIBUTING.md) and use `git commit -s`.

---

## Core app contributions

```bash
git commit -s -m "Your message"
```

See [../../CONTRIBUTING.md](../../CONTRIBUTING.md).
