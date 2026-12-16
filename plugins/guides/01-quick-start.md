**Guides: English only.**

# Quick start: make your first plugin (beginner)

This guide assumes you are new to contributing. Follow every step in order.

**Goal:** publish a small plugin in **your own GitHub repository**, then install it in Oxidesync with a URL.

Oxidesync will **not** merge your plugin source into this project. You own the code. Users install it themselves and see a third-party warning.

---

## What you need

1. A computer with a terminal (macOS Terminal, Windows Terminal, etc.)
2. [Git](https://git-scm.com/) installed  
   Check: `git --version`
3. A free [GitHub](https://github.com/) account
4. A copy of the Oxidesync repo on your machine (only to copy the template folder)

Optional but helpful: [GitHub Desktop](https://desktop.github.com/) if you prefer a GUI instead of git commands.

---

## Step 1 — Get the Oxidesync template folder

If you already cloned Oxidesync:

```bash
cd /path/to/oxidesync
ls plugins/catalog/example-declarative
```

You should see files like `plugin.json`, `icon.svg`, `header.svg`, `README.md`.

If you do **not** have Oxidesync cloned yet:

```bash
git clone https://github.com/WonderWeasel01/oxidesync.git
cd oxidesync
```

---

## Step 2 — Copy the template into a new folder (your plugin)

Pick a name for your plugin folder (example: `my-oxidesync-plugin`).

```bash
# From inside the oxidesync repo root:
cp -R plugins/catalog/example-declarative ~/my-oxidesync-plugin
cd ~/my-oxidesync-plugin
ls
```

You now have a **separate project**. This folder is yours. It is not part of Oxidesync anymore.

---

## Step 3 — Create a new public GitHub repository

1. Open [https://github.com/new](https://github.com/new)
2. Repository name: e.g. `my-oxidesync-plugin`
3. Visibility: **Public** (required so Oxidesync can download `plugin.json`)
4. Do **not** add a README / license in the GitHub UI (you already have files)
5. Click **Create repository**

GitHub will show a repo URL like:

```text
https://github.com/YOUR_GITHUB_USERNAME/my-oxidesync-plugin.git
```

Keep that URL. Replace `YOUR_GITHUB_USERNAME` with your real username everywhere below.

---

## Step 4 — Turn your folder into a git repo and push

In the terminal, still inside `~/my-oxidesync-plugin`:

```bash
git init
git add .
git commit -m "Initial Oxidesync plugin template"
git branch -M main
git remote add origin https://github.com/YOUR_GITHUB_USERNAME/my-oxidesync-plugin.git
git push -u origin main
```

If GitHub asks you to sign in, complete that, then run `git push -u origin main` again.

When it works, open:

```text
https://github.com/YOUR_GITHUB_USERNAME/my-oxidesync-plugin
```

You should see your files online.

---

## Step 5 — Replace the icon and header images

Your plugin needs two images:

| File | Purpose |
|------|---------|
| `icon.svg` | Small square logo |
| `header.svg` | Wide banner behind the logo |

Replace those files with your own (SVG is fine; PNG works too if you update the filenames in `plugin.json`).

Then push:

```bash
git add icon.svg header.svg
git commit -m "Add plugin branding"
git push
```

---

## Step 6 — Edit `plugin.json` (the important file)

Open `plugin.json` in any text editor.

Replace it with your own values. Example:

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

### Field guide (read this)

| Field | What to write |
|-------|----------------|
| `id` | Short unique id, lowercase with dashes: `my-stream` |
| `name` | Display name users see |
| `version` | Start at `1.0.0` |
| `description` | One short English sentence |
| `author` | Your GitHub username |
| `icon` | **Full HTTPS link** to your icon on GitHub (raw) |
| `headerBg` | **Full HTTPS link** to your header on GitHub (raw) |
| `repository` | Link to your GitHub repo page |
| `license` | Usually `MIT` |
| `capabilities` | Only features you actually support (see below) |
| `permissions` | Keep `resolve-https` and `embed-frame` for normal plugins |
| `resolve.movie` | HTTPS URL template for movies |
| `resolve.tv` | HTTPS URL template for series |

### URL placeholders Oxidesync fills in

| Token | Meaning |
|-------|---------|
| `{id}` | TMDB movie or TV id |
| `{season}` | Season number (default `1`) |
| `{episode}` | Episode number (default `1`) |
| `{media}` | `movie` or `tv` |

Example: if TMDB movie id is `550`, then

`https://example.com/embed/movie/{id}` → `https://example.com/embed/movie/550`

### Capabilities (only check what works)

| Value | What it unlocks in Oxidesync |
|-------|------------------------------|
| `play` | Play button in the library |
| `tv-proxy` | Play on TV / Send to TV |
| `party-share` | Catalog in the watch room |
| `series-next` | Soft “next episode” helpers |
| `intro-skip` | Skip intro / credits companion |

If you only support Play for now:

```json
"capabilities": ["play"]
```

More detail: [Surfaces](./02-surfaces.md).

---

## Step 7 — Save, commit, and push `plugin.json`

```bash
git add plugin.json
git commit -m "Configure plugin manifest"
git push
```

---

## Step 8 — Copy your install URL

Your install URL is the **raw** `plugin.json` file:

```text
https://raw.githubusercontent.com/YOUR_GITHUB_USERNAME/my-oxidesync-plugin/main/plugin.json
```

Test it: paste that URL into a browser. You must see JSON text, not a GitHub HTML page, and not a 404 error.

---

## Step 9 — Install it in Oxidesync

1. Open the Oxidesync app
2. Go to **Settings → Extensions**
3. Find **Install from author URL**
4. Paste your raw `plugin.json` URL
5. Click **Install**
6. Read the third-party warning → confirm
7. Click **Enable** if needed

Then test:

- Open a movie/show in the library → **Play** (needs `play`)
- **Play on TV** only if you included `tv-proxy`
- Watch room catalog only if you included `party-share`

---

## Step 10 — (Optional) Add a community link in Oxidesync

This does **not** put your code into Oxidesync. It only adds a link so people can find your plugin.

1. Fork `WonderWeasel01/oxidesync` on GitHub
2. Edit `plugins/community.json`
3. Add one object under `listings` (keep valid JSON commas):

```json
{
  "id": "my-stream",
  "name": "My Stream",
  "author": "YOUR_GITHUB_USERNAME",
  "description": "Stream movies and series via My Stream embeds.",
  "repository": "https://github.com/YOUR_GITHUB_USERNAME/my-oxidesync-plugin",
  "manifestUrl": "https://raw.githubusercontent.com/YOUR_GITHUB_USERNAME/my-oxidesync-plugin/main/plugin.json",
  "license": "MIT"
}
```

4. Open a pull request
5. Sign off your commits: `git commit -s -m "Add my-stream community link"`

Community links are **not** an Oxidesync endorsement. Users can upvote/downvote locally on their device.

---

## Updating your plugin later

1. Change files in `~/my-oxidesync-plugin`
2. Bump `"version"` in `plugin.json` (example: `1.0.1`)
3. `git add . && git commit -s -m "Describe your change" && git push`
4. Users can install/enable again from the same raw URL

---

## Common mistakes

| Mistake | Fix |
|---------|-----|
| Repo is private | Make it **public** |
| `icon` is `icon.svg` only | Use the full `raw.githubusercontent.com/...` HTTPS URL |
| Raw URL 404 | Check branch name (`main`) and file path |
| Forgot to push | `git push` after editing |
| Opened a PR that adds plugin **code** into Oxidesync | Don’t. Only optional **link** PRs to `community.json` |
| JSON syntax error (missing comma/quote) | Validate JSON (VS Code / jsonlint) before pushing |

---

## What not to do

- Do **not** open a PR that adds `plugins/catalog/<your-id>/` module code into Oxidesync
- Do **not** claim the plugin is “official Oxidesync”
- Do **not** expect Oxidesync maintainers to support your provider site

---

## Next reading

| Guide | When to read it |
|-------|-----------------|
| [Surfaces](./02-surfaces.md) | Choosing `capabilities` |
| [Declarative plugin](./03-declarative-plugin.md) | All `plugin.json` fields |
| [Sandbox](./08-sandbox.md) | Permissions / safety |
| [CONTRIBUTING](./CONTRIBUTING.md) | Publishing rules + community links |
| [Root CONTRIBUTING](../../CONTRIBUTING.md) | Contributing to the **core app** (not plugins) |
