**English only for guides and `plugin.json` text.**

# Contributing plugins

Want streaming in Oxidesync? PR a **declarative** `plugin.json` under `plugins/catalog/<id>/`.  
That one file is both the plugin and the Marketplace listing.

<p align="center">
  <a href="#1-fork--copy-the-template"><img src="https://img.shields.io/badge/1-Fork_+_template-0A84FF?style=for-the-badge" alt="Fork"></a>
  <a href="#2-edit-pluginjson"><img src="https://img.shields.io/badge/2-Edit_plugin.json-ff69b4?style=for-the-badge" alt="Edit"></a>
  <a href="#3-test-locally"><img src="https://img.shields.io/badge/3-Test_locally-22c55e?style=for-the-badge" alt="Test"></a>
  <a href="#4-open-a-pr"><img src="https://img.shields.io/badge/4-Open_a_PR-f59e0b?style=for-the-badge" alt="PR"></a>
  <a href="#faq"><img src="https://img.shields.io/badge/FAQ-111827?style=for-the-badge" alt="FAQ"></a>
</p>

<p align="center">
  <a href="./01-quick-start.md"><img src="https://img.shields.io/badge/Full_beginner_walkthrough-Quick_Start-blue?style=for-the-badge" alt="Quick Start"></a>
  <a href="../catalog"><img src="https://img.shields.io/badge/Community-Catalog-green?style=for-the-badge" alt="Catalog"></a>
  <a href="https://github.com/WonderWeasel01/oxidesync/issues/new"><img src="https://img.shields.io/badge/Ask-GitHub_Issue-6b7280?style=for-the-badge" alt="Issues"></a>
</p>

---

## New developer path

| Step | What you do |
|------|-------------|
| **1. Fork** | Fresh clone / fork of Oxidesync |
| **2. Add catalog plugin** | `plugins/catalog/<your-id>/plugin.json` (+ icon/header HTTPS URLs) |
| **3. Test locally** | Run the app → Extensions → Install |
| **4. PR** | Open a pull request — **no** separate `community.json` |

**Prefer** declarative `resolve` templates for Marketplace PRs.  
If your plugin **needs** a custom `module/` to work, you **must also edit** the frontend wiring — see [07-builtin](./07-builtin.md#when-a-module-is-required--edit-these-frontend-files).

---

## 1. Fork + copy the template

```bash
git clone https://github.com/WonderWeasel01/oxidesync.git
cd oxidesync
git checkout -b add-my-stream

cp -R plugins/catalog/example-declarative plugins/catalog/my-stream
# Remove template flag and rename in plugin.json
```

**Windows PowerShell:**

```powershell
git clone https://github.com/WonderWeasel01/oxidesync.git
cd oxidesync
git checkout -b add-my-stream
Copy-Item -Recurse plugins\catalog\example-declarative plugins\catalog\my-stream
```

| File | Purpose |
|------|---------|
| `plugin.json` | Manifest + Marketplace entry |
| `icon` / `headerBg` | HTTPS URLs to square logo + wide banner |
| `README.md` | Optional notes |

Set `"template": true` only on the example. Your plugin must **omit** `template` (or set it `false`).

---

## 2. Edit `plugin.json`

Required fields — see [03-declarative-plugin](./03-declarative-plugin.md):

- `id` — kebab-case, matches folder name when possible  
- `name`, `version`, `description`, `author`  
- `icon`, `headerBg` — HTTPS image URLs  
- `capabilities`, `permissions`  
- `resolve.movie`, `resolve.tv` — HTTPS URL templates  

Refresh the Marketplace index (also runs from Next config):

```bash
node scripts/sync-marketplace.mjs
```

---

## 3. Test locally

```bash
cd frontend && npm install && npm run dev
# or desktop / tauri flow you normally use
```

1. Open **Settings → Extensions**  
2. Find your plugin in **Marketplace**  
3. Accept the third-party warning → **Install**  
4. Play a title and confirm the embed loads  

---

## 4. Open a PR

```bash
git add plugins/catalog/my-stream
git add plugins/marketplace.json   # if sync updated it
git commit -s -m "Add my-stream community plugin"
git push -u origin HEAD
```

Open a PR against `main`. Use the PR checklist: community **catalog plugin** (declarative only).

---

## FAQ

### Do I still need my own GitHub repo for the plugin?

Not for listing. Marketplace reads `plugins/catalog/<id>/plugin.json` in Oxidesync. You may still keep a separate repo for your embed player / docs and link it via `repository` / `homepage`.

### Can I add a custom `module/`?

Prefer declarative Marketplace plugins. If the plugin **needs** a module to work:

1. Put code in `plugins/catalog/<id>/module/`
2. **Edit** `frontend/lib/plugins/moduleLoaders.ts` (add a static loader)
3. **Edit** `frontend/lib/plugins/plugin-modules.d.ts` when TypeScript needs a concrete `declare module`

Without those frontend edits the bundler never includes the module. Full steps: [07-builtin](./07-builtin.md#when-a-module-is-required--edit-these-frontend-files).

Declarative-only PRs stay the default for community Marketplace listings.

### Why is `example-declarative` not in Marketplace?

It has `"template": true` (and an `example-` id). Templates are skipped by `scripts/sync-marketplace.mjs`.

### Do I edit `marketplace.json` by hand?

No. Run `node scripts/sync-marketplace.mjs` (or let Next config regenerate it).

### Is a merged plugin an endorsement?

No. Users still accept a third-party warning. Resolve URLs are the author’s responsibility.

---

## Need help?

Open a [GitHub Issue](https://github.com/WonderWeasel01/oxidesync/issues/new) on Oxidesync.
