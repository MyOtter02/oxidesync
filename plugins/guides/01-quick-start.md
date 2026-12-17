**Guides: English only.**

# Quick start: make your first plugin (beginner)

This guide assumes you are new. Follow every step in order.

**Goal:** add `plugins/catalog/<id>/plugin.json` in a fork, open a PR, then enable it in Oxidesync Extensions.

There is **no** separate `community.json` link file. The catalog `plugin.json` is both the plugin and the Marketplace listing.

<p align="center">
  <a href="./CONTRIBUTING.md"><img src="https://img.shields.io/badge/CONTRIBUTING-Detail-111827?style=for-the-badge" alt="CONTRIBUTING"></a>
</p>

---

## What you need

1. A terminal  
2. [Git](https://git-scm.com/) — `git --version`  
3. A free [GitHub](https://github.com/) account  
4. Node.js 22+ to run Oxidesync locally  

---

## Step 1 — Clone and copy the template

```bash
git clone https://github.com/YOUR_USER/oxidesync.git   # or fork first
cd oxidesync
git checkout -b add-my-stream
cp -R plugins/catalog/example-declarative plugins/catalog/my-stream
```

---

## Step 2 — Edit `plugin.json`

Open `plugins/catalog/my-stream/plugin.json`:

1. Remove `"template": true`  
2. Set `id` to `my-stream` (match the folder)  
3. Set `name`, `author`, `description`  
4. Set `icon` / `headerBg` to HTTPS image URLs  
5. Set `resolve.movie` and `resolve.tv` to your embed URL templates  

Placeholders: `{id}`, `{season}`, `{episode}`, `{media}` — see [03-declarative-plugin](./03-declarative-plugin.md).

```bash
node scripts/sync-marketplace.mjs
```

---

## Step 3 — Test locally

Run the app the way you normally develop (frontend / desktop). Then:

**Settings → Extensions** → Install your plugin → accept the warning → **Play** a title.

---

## Step 4 — Pull request

```bash
git add plugins/catalog/my-stream plugins/marketplace.json
git commit -s -m "Add my-stream community plugin"
git push -u origin HEAD
```

Open a PR to `WonderWeasel01/oxidesync`. After merge, Marketplace shows your plugin for everyone.

---

## Next

- [CONTRIBUTING](./CONTRIBUTING.md) — rules + FAQ  
- [Surfaces](./02-surfaces.md) — which capabilities to declare  
- [Sandbox](./08-sandbox.md) — permissions  
