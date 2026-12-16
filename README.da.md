<p align="center">
  <img src="assets/oxidesync-wordmark.png" alt="Oxide Sync" width="420">
</p>

<p align="center">
  <strong>WatchParty + katalog.<br>
  Del YouTube, filer og mere — eller browse titler alene.<br>
  Host på din computer, del ét link — venner åbner i deres browser.</strong>
</p>

<p align="center">
  <a href="https://github.com/WonderWeasel01/oxidesync/releases/latest"><img src="https://img.shields.io/badge/Download-Windows-0A84FF?style=for-the-badge" alt="Download"></a>
  <a href="#-hurtig-start"><img src="https://img.shields.io/badge/Hurtig_start-nemt-blue?style=for-the-badge" alt="Hurtig start"></a>
  <img src="https://img.shields.io/badge/License-MIT-yellow?style=for-the-badge" alt="License">
</p>

---

## 🚀 Hurtig start

Ingen terminal. Ingen kode.

### 1. Download

| Din computer | Hent dette |
|--------------|------------|
| **Windows** | [Download installeren](https://github.com/WonderWeasel01/oxidesync/releases/latest) — vælg filen der ender på **`setup.exe`** |
| **Mac** | Kommer snart på samme [Releases](https://github.com/WonderWeasel01/oxidesync/releases)-side |

Vil du hellere have en zip uden installation? På Windows kan du hente den **portable** `.zip`, pakke den ud og køre `Oxidesync.exe`.

### 2. Installér & åbn

1. Dobbeltklik på den downloadede fil.
2. Følg installeren (Windows kan vise en SmartScreen-advarsel — klik **More info**, derefter **Run anyway**).
3. Åbn **Oxidesync** fra Start-menuen eller skrivebordet.

Første start kan tage et par sekunder, mens appen gør klar.

### 3. Hold en WatchParty

1. Opret et rum i appen.
2. Del en video — **YouTube**, en fil på din PC, eller et andet understøttet link.
3. Kopiér invitationslinket og send det til venner.
4. De åbner linket i en almindelig browser — de behøver ikke installere noget.
5. Alle er synkroniseret: play, pause og scrub sammen.

> Tip: skal venner joine uden for dit hjemmenetværk, tilføj din gratis **ngrok**-token under **Settings**, så share-linket virker over internettet.

### 4. Browse kataloget

Browse film og serier i solo-kataloget — plakater, detaljer og fortsæt-med-at-se på computeren (eller på et forbundet LG TV).

<p align="center">
  <img src="assets/solo-bg.png" alt="WatchParty og katalog" width="720">
</p>

---

## ✨ Det får du

| | |
|---|---|
| **WatchParty** | Synkroniserede rum til **YouTube**, lokale filer og andre links, du deler. |
| **Ét share-link** | Venner joiner i browseren. Intet uploades til os som tjeneste. |
| **Katalog** | Browse titler, artwork og detaljer — bibliotek-stil ved siden af WatchParty. |
| **Din maskine hoster** | Desktop-appen kører rummet; gæster behøver kun en browser. |
| **LG TV (valgfrit)** | Party-skærm eller katalog-browse på et forbundet LG TV. |
| **Themes** | Skift look under Settings. |

---

## 📺 LG TV (valgfrit)

Større skærm til WatchParty eller katalog-browse.

1. Åbn Oxidesync på computeren.
2. Forbind din LG webOS-TV under Settings.
3. Brug den til party’en eller til at browse kataloget, når den er linket.

Flere detaljer: [webos/README.md](webos/README.md).

---

## 🛠 Til udviklere

Byg fra kilde, Docker, arkitektur og sync-protokol findes i repo-mapperne:

- Desktop-pakning → [tauri/README.md](tauri/README.md)
- Marketing-site & release-API → [website/README.md](website/README.md)
- Themes → [themes/README.da.md](themes/README.da.md)

**Katalog (TMDB):** release-builds bager din nøgle ind, så installationer virker uden bruger-setup. Tilføj GitHub Actions-secret `TMDB_API_KEY`, og tag `v*` (eller kør **Release**-workflow). Lokalt: `export TMDB_API_KEY=…` eller `webos/data/config.local.json` (gitignored). Commit aldrig nøglen.

---

## 📄 Licens & jura

### Software (MIT)

Oxidesyncs **kode** er open source under **[MIT-licensen](LICENSE)**.

Du må bruge den gratis, dele den, ændre den og udgive egne builds — bare behold licens-notitsen. Softwaren leveres **som den er**, uden garanti.

### Indhold & copyright

Oxidesync er en **personlig, self-hostet** app (WatchParty + katalog) — ingen abonnementer, ingen uploads til os som tjeneste.

- Vi **ejer ikke** de videoer, kanaler, artwork eller varemærker, du deler i et rum (fx YouTube).
- Du deler det, du vælger (links eller lokale filer); afspilning følger kildens egne vilkår.
- Kataloginfo (titler, plakater, beskrivelser) kommer typisk fra **tredjeparter** som TMDB.
- Lokale filer bliver på **din** computer. Vi gemmer **ikke** et permanent videobibliotek på Oxidesync-servere.
- Du er selv ansvarlig for at følge de love og vilkår, der gælder for dig.

**Copyright-ejere:** vi reagerer på verificerede henvendelser. Bed om at en titel ekskluderes fra det, vi styrer, via et GitHub-issue mærket `Copyright:` med detaljerne i [`LEGAL.md`](LEGAL.md). Når det er verificeret, blokerer vi titlen i browse, søgning og relaterede flader vi kontrollerer — vi kan ikke fjerne materiale fra sider vi ikke styrer eller andres installationer.

Fuld tekst (eksklusion, grænser, fejlagtige blokeringer): **[`LEGAL.md`](LEGAL.md)** · Kode-licens: **[`LICENSE`](LICENSE)**
