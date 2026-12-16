**English only for guides and `plugin.json` text.**

# Contributing plugins (start here if you are new)

Want to add streaming to Oxidesync? You build a **plugin in your own GitHub repo**.  
Oxidesync only defines the API. **Your code stays yours.**

### New developer? Do this first

1. **Copy the template down** (section below)  
2. **Upload it to your GitHub** (section below)  
3. Follow the full walkthrough: **[01 — Quick start](./01-quick-start.md)** (edit `plugin.json`, install URL, test)

---

## Download / copy the template (how to get the files)

You only need the **example folder** from Oxidesync. You do **not** put your finished plugin back into Oxidesync.

### Option A — You already have Oxidesync on your computer

Open a terminal in the Oxidesync project root (the folder that contains `plugins/`).

```bash
# See the template
ls plugins/catalog/example-declarative

# Copy it somewhere new (YOUR plugin project)
cp -R plugins/catalog/example-declarative ~/my-oxidesync-plugin
cd ~/my-oxidesync-plugin
ls
```

You should see at least: `plugin.json`, `icon.svg`, `header.svg`, `README.md`.

**Windows (PowerShell):**

```powershell
Copy-Item -Recurse plugins\catalog\example-declarative $HOME\my-oxidesync-plugin
cd $HOME\my-oxidesync-plugin
dir
```

### Option B — You do not have Oxidesync yet (clone, then copy)

```bash
git clone https://github.com/WonderWeasel01/oxidesync.git
cd oxidesync
cp -R plugins/catalog/example-declarative ~/my-oxidesync-plugin
cd ~/my-oxidesync-plugin
```

You can delete the big `oxidesync` clone later if you only needed the template.

### Option C — Download ZIP from GitHub (no git clone)

1. Open [https://github.com/WonderWeasel01/oxidesync](https://github.com/WonderWeasel01/oxidesync)  
2. Click the green **Code** button → **Download ZIP**  
3. Unzip the file  
4. Copy the folder  
   `oxidesync-main/plugins/catalog/example-declarative`  
   to something like  
   `my-oxidesync-plugin` on your Desktop or home folder  

Same result: a small folder that is **your** plugin project.

### What you copied

| File | Purpose |
|------|---------|
| `plugin.json` | Manifest Oxidesync reads (edit this) |
| `icon.svg` | Square logo (replace + use raw HTTPS URL) |
| `header.svg` | Wide banner (replace + use raw HTTPS URL) |
| `README.md` | Notes for your repo |

---

## Upload to GitHub (publish your plugin)

Oxidesync installs plugins from a **public** raw URL. So you must upload your folder to **your** GitHub account.

### 1. Create an empty public repository

1. Go to [https://github.com/new](https://github.com/new)  
2. **Repository name:** e.g. `my-oxidesync-plugin`  
3. Set visibility to **Public**  
4. Leave “Add a README” **unchecked** (you already have files)  
5. Click **Create repository**

Copy the repo URL GitHub shows, for example:

```text
https://github.com/YOUR_GITHUB_USERNAME/my-oxidesync-plugin.git
```

### 2. Upload with git (terminal)

In your plugin folder (`~/my-oxidesync-plugin`):

```bash
cd ~/my-oxidesync-plugin

git init
git add .
git commit -m "Initial Oxidesync plugin template"

git branch -M main
git remote add origin https://github.com/YOUR_GITHUB_USERNAME/my-oxidesync-plugin.git
git push -u origin main
```

Replace `YOUR_GITHUB_USERNAME` with your real username.

If GitHub asks you to log in or use a Personal Access Token / GitHub CLI, finish that, then run `git push -u origin main` again.

### 3. Upload with GitHub Desktop (GUI, no terminal)

1. Install [GitHub Desktop](https://desktop.github.com/) and sign in  
2. **File → Add local repository** → choose `my-oxidesync-plugin`  
   (If it says not a git repo: **create a repository** from that folder)  
3. Write a summary → **Commit to main**  
4. **Publish repository** → make sure **Keep this code private** is **off** (public)  
5. Confirm on github.com that your files appear  

### 4. Check that the upload worked

Open:

```text
https://github.com/YOUR_GITHUB_USERNAME/my-oxidesync-plugin
```

You should see `plugin.json` and your icons.

Then open the **raw** install URL in a browser (must show JSON text, not the GitHub webpage):

```text
https://raw.githubusercontent.com/YOUR_GITHUB_USERNAME/my-oxidesync-plugin/main/plugin.json
```

If that 404s: wrong username, repo name, branch (`main`), or the file was not pushed.

### 5. After you edit files later (update / re-upload)

```bash
cd ~/my-oxidesync-plugin
# edit plugin.json / icons …
git add .
git commit -m "Update plugin"
git push
```

In GitHub Desktop: commit → **Push origin**.

Bump `"version"` in `plugin.json` when you publish a real change (e.g. `1.0.0` → `1.0.1`).

---

## After upload — finish the plugin

Still need to:

1. Edit `plugin.json` (ids, resolve URLs, capabilities) — see [Quick start](./01-quick-start.md)  
2. Point `icon` / `headerBg` at **raw.githubusercontent.com** HTTPS links  
3. Install in Oxidesync: **Settings → Extensions** → paste the raw `plugin.json` URL  

---

## How the model works (simple)

1. **Oxidesync** = catalog app + plugin API  
2. **You** = publish `plugin.json` (and icons) in **your** public repo  
3. **Users** = paste your raw `plugin.json` URL in **Settings → Extensions**, accept a third-party warning, install  
4. **Optional** = open a PR that only adds a **link** to [`../community.json`](../community.json) (not your source code)

Official Oxidesync builds do **not** ship third-party stream plugin code.

---

## What Oxidesync owns vs what you own

| Oxidesync | You |
|-----------|-----|
| Plugin API (`plugin.json` shape) | Your repository |
| Catalog / TV proxy host (core app) | Your license and updates |
| Optional community **links** list | Support for your plugin |
| | Liability for what your plugin does |

---

## Plugin surfaces (`capabilities`)

In `plugin.json`, list **only** what you support:

| Capability | Unlocks |
|------------|---------|
| `play` | Play in the library |
| `tv-proxy` | Play on TV / Send to TV |
| `party-share` | Catalog in the watch room |
| `series-next` | Soft next-episode helpers |
| `intro-skip` | Skip intro / credits companion |

Details: [Surfaces](./02-surfaces.md).

---

## Prefer declarative plugins (no custom JavaScript)

Declarative plugins map TMDB ids → HTTPS embed URLs.  
Oxidesync builds the URL. **Your plugin does not run custom JS inside Oxidesync.**

Minimal example:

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

More: [Declarative plugin](./03-declarative-plugin.md), [Sandbox](./08-sandbox.md).

---

## Optional: add a community link (not your code)

Only metadata — **no** plugin source in Oxidesync:

1. Fork `WonderWeasel01/oxidesync`  
2. Add an entry under `listings` in [`../community.json`](../community.json)  
3. Open a PR with a signed-off commit: `git commit -s -m "Add my-stream community link"`  

That list is **links only**, not an endorsement. Users may vote / see install counts **on their device**.

---

## What not to do

- Do **not** open PRs that add stream implementation under `plugins/catalog/<id>/module` into Oxidesync  
- Do **not** expect Oxidesync to review or warranty your plugin  
- Do **not** claim official Oxidesync affiliation  
- Do **not** keep the GitHub repo **private** (raw install URLs will fail)

Custom players/modules stay in **your** project. See [Modules](./07-builtin.md).

---

## Contributing to the core Oxidesync app (not a plugin)

Fixes to the app itself, docs, or community **links** use a normal PR with DCO:

```bash
git commit -s -m "Your message"
```

See the root [CONTRIBUTING.md](../../CONTRIBUTING.md).
