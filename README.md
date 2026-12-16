<p align="center">
  <img src="assets/oxidesync-wordmark.png" alt="Oxide Sync" width="420">
</p>

<p align="center">
  <strong>WatchParty + catalog.<br>
  Share YouTube, files, and more — or browse titles alone.<br>
  Host on your computer, share one link — friends join in their browser.</strong>
</p>

<p align="center">
  <a href="https://github.com/WonderWeasel01/oxidesync/releases/latest"><img src="https://img.shields.io/badge/Download-Windows-0A84FF?style=for-the-badge" alt="Download"></a>
  <a href="#-quick-start"><img src="https://img.shields.io/badge/Quick_Start-easy-blue?style=for-the-badge" alt="Quick Start"></a>
  <img src="https://img.shields.io/badge/License-MIT-yellow?style=for-the-badge" alt="License">
</p>

---

## 🚀 Quick start

No terminal. No coding.

### 1. Download

| Your computer | What to get |
|---------------|-------------|
| **Windows** | [Download the installer](https://github.com/WonderWeasel01/oxidesync/releases/latest) — choose the file ending in **`setup.exe`** |
| **Mac** | Coming soon on the same [Releases](https://github.com/WonderWeasel01/oxidesync/releases) page |

Prefer a zip with no install? On Windows you can also grab the **portable** `.zip`, unzip it, and run `Oxidesync.exe`.

### 2. Install & open

1. Double-click the downloaded file.
2. Finish the installer (Windows may show a SmartScreen warning — click **More info**, then **Run anyway**).
3. Open **Oxidesync** from the Start menu or desktop.

The first launch can take a few seconds while the app starts.

### 3. Host a WatchParty

1. In the app, create a room.
2. Share a video — **YouTube**, a file on your PC, or another supported link.
3. Copy the invite link and send it to friends.
4. They open the link in a normal browser — they don’t need to install anything.
5. Everyone stays in sync: play, pause, and seek together.

> Tip: for friends outside your home network, add your free **ngrok** token under **Settings** so the share link works over the internet.

### 4. Browse the catalog

Browse movies and series in the solo catalog — posters, details, and continue watching on your computer (or on a linked LG TV).

<p align="center">
  <img src="assets/solo-bg.png" alt="WatchParty and catalog" width="720">
</p>

---

## ✨ What you get

| | |
|---|---|
| **WatchParty** | Synced rooms for **YouTube**, local files, and other links you share. |
| **One share link** | Friends join in the browser. Nothing uploads to us as a service. |
| **Catalog** | Browse titles, artwork, and details — a library-style companion to WatchParty. |
| **Your machine hosts** | The desktop app runs the room; guests only need a browser. |
| **LG TV (optional)** | Party screen or catalog browse on a linked LG TV. |
| **Themes** | Customize the look under Settings. |

---

## 📺 LG TV (optional)

Use a bigger screen for WatchParty or catalog browse.

1. Open Oxidesync on your computer.
2. Connect your LG webOS TV in Settings.
3. Use it for the party or to browse the catalog once it’s linked.

More detail: [webos/README.md](webos/README.md).

---

## 🛠 For developers

Building from source, Docker, architecture, and the sync protocol live in the repo folders:

- Desktop packaging → [tauri/README.md](tauri/README.md)
- Marketing site & release API → [website/README.md](website/README.md)
- Themes → [themes/README.md](themes/README.md)

**Catalog (TMDB):** release builds bake in your key so installs work without user setup. Add a GitHub Actions secret named `TMDB_API_KEY`, then tag `v*` (or run the **Release** workflow). Locally: `export TMDB_API_KEY=…` or `webos/data/config.local.json` (gitignored). Never commit the key.

---

## 📄 License & legal

### Software (MIT)

Oxidesync’s **code** is open source under the **[MIT License](LICENSE)**.

You can use it free, share it, change it, and ship your own builds — just keep the license notice. The software is provided **as is**, without warranty.

### Content & copyright

Oxidesync is a **personal, self-hosted** app (WatchParty + catalog) — no subscriptions, no uploads to us as a service.

- We do **not** own the videos, channels, artwork, or trademarks you share in a room (e.g. YouTube).
- You share what you choose (links or local files); playback follows the source’s own terms.
- Catalog info (titles, posters, descriptions) typically comes from **third parties** such as TMDB.
- Local files stay on **your** computer. We do **not** keep a permanent video library on Oxidesync servers.
- You are responsible for following the laws and terms that apply to you.

**Copyright owners:** we act on verified notices. To ask for a title to be excluded from what we control, open a GitHub issue marked `Copyright:` with the details in [`LEGAL.md`](LEGAL.md). Once verified we block it across browse, search, and related surfaces we control — we cannot remove material from sites we do not control or other people’s installs.

Full notice (exclusion process, limits, mistaken blocks): **[`LEGAL.md`](LEGAL.md)** · Code license: **[`LICENSE`](LICENSE)**
