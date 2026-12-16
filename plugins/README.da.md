<h1 align="center">
  <img src="../assets/icon.png" alt="" width="56" style="vertical-align: middle;">&nbsp;
  Oxidesync plugins
</h1>

<p align="center">
  <strong>Valgfrie stream-extensions til katalog-biblioteket.<br>
  Kun reviewed plugins — ingen sideloading.</strong>
</p>

<p align="center">
  <a href="guides/01-quick-start.md"><img src="https://img.shields.io/badge/Quick_Start-10_min-blue?style=for-the-badge" alt="Quick Start"></a>
  <a href="guides/CONTRIBUTING.md"><img src="https://img.shields.io/badge/Contribute-PR-ff69b4?style=for-the-badge" alt="Contribute"></a>
  <a href="registry.json"><img src="https://img.shields.io/badge/Registry-JSON-green?style=for-the-badge" alt="Registry"></a>
</p>

<p align="center"><strong>Guides og plugin-indsendelser er kun på engelsk.</strong></p>

Oxidesync er et **katalog / list-bibliotek** som standard. Streaming låses op når brugere aktiverer et reviewed plugin under **Settings → Extensions**.

---

## 📖 Guides

Guides, CONTRIBUTING og PR’er er **English only**:

| Guide | Indhold |
|-------|---------|
| [Quick start](./guides/01-quick-start.md) | Første deklarative plugin (~10 min) |
| [Surfaces](./guides/02-surfaces.md) | Play, TV-proxy, watch room |
| [Declarative plugin](./guides/03-declarative-plugin.md) | `plugin.json`, templates, registry |
| [Play button](./guides/04-play-button.md) | Play i biblioteket |
| [TV proxy](./guides/05-tv-proxy.md) | Core-proxy + dit stream |
| [Watch room](./guides/06-watch-room.md) | Catalog / party-share |
| [Builtin plugins](./guides/07-builtin.md) | Custom player |
| [CONTRIBUTING](./guides/CONTRIBUTING.md) | PR-regler, review, sikkerhed |

---

## 📂 Mapper

| Sti | Rolle |
|-----|-------|
| [`registry.json`](./registry.json) | Officiel liste appen henter |
| [`guides/`](./guides/) | Alle contributor-guides (kun engelsk) |
| [`catalog/<plugin-id>/`](./catalog/) | Reviewed plugins + deklarativ skabelon |
| [`catalog/example-declarative/`](./catalog/example-declarative/) | Kopiér som skabelon (ikke i registry) |

---

## ✅ Vigtigt

- **TV-proxy host er core** (appen). Plugins leverer stream-URL / resolve.
- **`capabilities` er en afkrydsning:** kun `play` / `tv-proxy` / `party-share` / `series-next` / `intro-skip` I understøtter.
- **Ingen sideloading.** Kun plugins merged efter review.
- **Pull requests, `plugin.json` og guide-tekst skal være på engelsk.**
