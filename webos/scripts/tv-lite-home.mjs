/**
 * ES5 OxideSolo home for older webOS (e.g. webOS 4 / Chromium 53).
 * Served by serve-tv at /tv/home — no React / Next required on the TV.
 */
export function renderTvLiteHome() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>OxideSolo</title>
  <style>
    html, body {
      margin: 0; height: 100%; background: #0b0d12; color: #f3f4f6;
      font-family: Helvetica, Arial, sans-serif; overflow: hidden;
    }
    #app { position: absolute; top: 0; right: 0; bottom: 0; left: 0; }
    .screen {
      position: absolute; top: 0; right: 0; bottom: 0; left: 0;
      display: none;
    }
    .screen.is-on { display: block; }
    .center {
      position: absolute; left: 0; right: 0; top: 16%;
      text-align: center; padding: 0 4vw;
    }
    .brand-logo {
      display: block; margin: 0 auto 2vh;
      width: 22vw; height: auto;
      max-width: 420px;
    }
    .sub { font-size: 1.7vw; opacity: 0.65; margin: 0 0 4vh; }
    .profiles {
      list-style: none; margin: 0 auto; padding: 0;
      text-align: center; font-size: 0; max-width: 90vw;
    }
    .profiles li {
      display: inline-block; vertical-align: top;
      width: 14vw; margin: 0 1.4vw 2vh; text-align: center;
    }
    .avatar {
      position: relative;
      width: 11vw; height: 11vw; margin: 0 auto 1.2vh;
      border-radius: 18%; overflow: hidden;
      border: 0.28vw solid rgba(255,255,255,0.18);
      background: #1a1f2b;
      -webkit-box-sizing: border-box; box-sizing: border-box;
    }
    .avatar img {
      position: absolute; top: 50%; left: 50%;
      width: auto; height: auto; min-width: 100%; min-height: 100%;
      display: block;
      -webkit-transform: translate(-50%, -50%);
      transform: translate(-50%, -50%);
    }
    .avatar .letter {
      position: absolute; top: 0; right: 0; bottom: 0; left: 0;
      display: table; width: 100%; height: 100%;
    }
    .avatar .letter span {
      display: table-cell; vertical-align: middle; text-align: center;
      font-size: 4vw; font-weight: 700; color: #9ca3af;
    }
    .pname {
      font-size: 1.45vw; white-space: nowrap; overflow: hidden;
      text-overflow: ellipsis;
    }
    .is-focus .avatar {
      border-color: #7dd3a0;
      -webkit-box-shadow: 0 0 0 0.35vw rgba(125,211,160,0.35);
      box-shadow: 0 0 0 0.35vw rgba(125,211,160,0.35);
      -webkit-transform: scale(1.06); transform: scale(1.06);
    }
    .is-focus .pname { color: #7dd3a0; }

    .topnav {
      position: absolute; left: 0; right: 0; top: 0; height: 9.5vh;
      padding: 0 2vw;
      background: -webkit-linear-gradient(top, rgba(11,13,18,0.98), rgba(11,13,18,0.82));
      background: linear-gradient(to bottom, rgba(11,13,18,0.98), rgba(11,13,18,0.82));
      -webkit-box-sizing: border-box; box-sizing: border-box;
      z-index: 5;
    }
    .topnav-inner { height: 100%; display: table; width: 100%; }
    .topnav-left, .topnav-mid, .topnav-right {
      display: table-cell; vertical-align: middle;
    }
    .topnav-left { width: 16vw; }
    .topnav-right { width: 10vw; text-align: right; }
    .topnav .brand-logo {
      display: block; margin: 0;
      width: 12vw; height: auto;
      max-height: 5.5vh;
    }
    .nav-tabs {
      list-style: none; margin: 0; padding: 0; font-size: 0; text-align: center;
    }
    .nav-tabs li { display: inline-block; vertical-align: middle; margin: 0 0.25vw; }
    .nav-tab {
      display: inline-block; padding: 1vh 1.1vw;
      font-size: 1.2vw; font-weight: 700; letter-spacing: 0.04em;
      text-transform: uppercase; color: rgba(243,244,246,0.55);
      border: 0.18vw solid transparent; border-radius: 999px;
    }
    .nav-tab.is-active {
      color: #f3f4f6; background: rgba(125,211,160,0.12);
      border-color: rgba(125,211,160,0.35);
    }
    .nav-tab.is-focus {
      color: #0b0d12; background: #7dd3a0; border-color: #7dd3a0;
    }
    .nav-profile {
      display: inline-block; width: 4.2vh; height: 4.2vh;
      border-radius: 18%; overflow: hidden; position: relative;
      border: 0.2vw solid rgba(255,255,255,0.22); background: #1a1f2b;
      vertical-align: middle;
    }
    .nav-profile img {
      position: absolute; top: 50%; left: 50%;
      min-width: 100%; min-height: 100%;
      -webkit-transform: translate(-50%, -50%);
      transform: translate(-50%, -50%);
    }
    .nav-profile.is-focus {
      border-color: #7dd3a0;
      -webkit-box-shadow: 0 0 0 0.25vw rgba(125,211,160,0.4);
      box-shadow: 0 0 0 0.25vw rgba(125,211,160,0.4);
    }
    .nav-who {
      display: inline-block; vertical-align: middle; margin-right: 0.7vw;
      font-size: 1.1vw; opacity: 0.7; max-width: 7vw;
      overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    }

    /* Scrollable content — overflow:auto so rows stay on screen */
    .rows {
      position: absolute; left: 0; right: 0; top: 10.5vh; bottom: 5.5vh;
      overflow-x: hidden; overflow-y: auto;
      padding: 0 0 4vh; -webkit-overflow-scrolling: touch;
    }
    .rows.has-search-dock { bottom: 35vh; }
    .row { margin: 0 0 2.6vh; }
    .row h2 {
      margin: 0 0 1vh 3vw; font-size: 1.5vw; font-weight: 700;
      letter-spacing: 0.04em; text-transform: uppercase; opacity: 0.9;
    }
    .scroller {
      white-space: nowrap; overflow: hidden; padding: 0.5vh 0 0.5vh 3vw;
      font-size: 0;
    }
    .card {
      display: inline-block; vertical-align: top;
      width: 10.8vw; margin-right: 0.95vw; text-align: left;
    }
    /* TMDB posters are 2:3 — lock frame, cover without stretch */
    .poster {
      position: relative; width: 100%; height: 0; padding-bottom: 150%;
      border-radius: 0.55vw; overflow: hidden; background: #151922;
      border: 0.22vw solid transparent;
      -webkit-box-sizing: border-box; box-sizing: border-box;
    }
    .poster img {
      position: absolute; top: 0; left: 0;
      display: block; border: 0;
      width: 100%; height: 100%;
      -o-object-fit: cover; object-fit: cover;
      -o-object-position: center top; object-position: center top;
    }
    .card .title {
      margin-top: 0.6vh; font-size: 1.05vw; white-space: nowrap;
      overflow: hidden; text-overflow: ellipsis; opacity: 0.85;
    }
    .card.is-focus .poster {
      border-color: #7dd3a0;
      -webkit-box-shadow: 0 0 0 0.28vw rgba(125,211,160,0.35);
      box-shadow: 0 0 0 0.28vw rgba(125,211,160,0.35);
      -webkit-transform: scale(1.04); transform: scale(1.04);
    }
    .card.is-focus .title { color: #7dd3a0; opacity: 1; }

    /* Fixed bottom search bar (keyboard stays put; results scroll above) */
    .search-dock {
      display: none;
      position: absolute; left: 0; right: 0; bottom: 0;
      height: 34vh; padding: 1.2vh 2vw 3.8vh;
      background: -webkit-linear-gradient(top, rgba(11,13,18,0.2), rgba(11,13,18,0.98) 18%);
      background: linear-gradient(to bottom, rgba(11,13,18,0.2), rgba(11,13,18,0.98) 18%);
      border-top: 0.15vw solid rgba(255,255,255,0.12);
      -webkit-box-sizing: border-box; box-sizing: border-box;
      z-index: 6;
    }
    .search-dock.is-on { display: block; }
    .search-query {
      min-height: 4.2vh; margin: 0 auto 1.1vh; padding: 1vh 1.4vw;
      max-width: 86vw;
      border: 0.18vw solid rgba(255,255,255,0.18); border-radius: 0.55vw;
      background: rgba(255,255,255,0.05); font-size: 1.55vw;
      letter-spacing: 0.04em; white-space: nowrap;
      overflow: hidden; text-overflow: ellipsis;
    }
    .search-query.is-empty { opacity: 0.45; }
    .kbd {
      font-size: 0; max-width: 92vw; margin: 0 auto;
      text-align: center;
      padding-bottom: 0.6vh;
    }
    .kbd-row {
      display: block; font-size: 0; margin: 0 0 0.55vh; text-align: center;
      white-space: nowrap;
    }
    .kbd-row.is-actions {
      margin-top: 0.85vh;
      margin-bottom: 0.4vh;
    }
    .kbd-key {
      display: inline-block; vertical-align: top;
      width: 5vw; height: 4.4vh; line-height: 4.4vh;
      margin: 0.25vh 0.22vw; text-align: center;
      font-size: 1.25vw; font-weight: 700;
      border: 0.16vw solid rgba(255,255,255,0.16);
      border-radius: 0.4vw; background: rgba(255,255,255,0.05);
      -webkit-box-sizing: border-box; box-sizing: border-box;
    }
    .kbd-key.is-wide { width: 11vw; }
    .kbd-key.is-space { width: 36vw; }
    .kbd-key.is-focus {
      color: #0b0d12; background: #7dd3a0; border-color: #7dd3a0;
    }

    /* Profile gate messages only (no bottom guide bar on browse/search). */
    #gate-status {
      margin: 2.2vh auto 0; max-width: 70vw;
      text-align: center; font-size: 1.25vw; opacity: 0.7;
    }
    #gate-status.err { color: #fca5a5; opacity: 0.95; }
  </style>
</head>
<body>
  <div id="app">
    <div id="gate" class="screen is-on">
      <div class="center">
        <img class="brand-logo" src="/oxidesync-wordmark.png" alt="Oxide Sync" />
        <p class="sub" id="gate-sub">Who&rsquo;s watching?</p>
        <ul class="profiles" id="profiles"></ul>
        <p id="gate-status">Loading profiles…</p>
      </div>
    </div>
    <div id="home" class="screen">
      <div class="topnav" id="topnav">
        <div class="topnav-inner">
          <div class="topnav-left">
            <img class="brand-logo" src="/oxidesync-wordmark.png" alt="Oxide Sync" />
          </div>
          <div class="topnav-mid"><ul class="nav-tabs" id="nav-tabs"></ul></div>
          <div class="topnav-right">
            <span class="nav-who" id="who"></span>
            <span class="nav-profile" id="nav-profile"></span>
          </div>
        </div>
      </div>
      <div class="rows" id="rows"></div>
      <div id="search-dock" class="search-dock">
        <div id="search-query" class="search-query is-empty">Type to search…</div>
        <div id="search-kbd" class="kbd"></div>
      </div>
    </div>
  </div>
  <script>
    (function () {
      var PROFILE_KEY = "oxidesync_tv_profile_id";
      var PAGE_KEY = "oxidesync_tv_page";
      var NAV = [
        { id: "home", label: "Home" },
        { id: "movies", label: "Movies" },
        { id: "tv", label: "TV" },
        { id: "anime", label: "Anime" },
        { id: "search", label: "Search" },
        { id: "bookmarks", label: "Bookmarks" }
      ];
      /* Bottom-bar QWERTY — Space centered on the action row (no GO; ↑ from top letters → results). */
      var KBD_ROWS = [
        "QWERTYUIOP".split(""),
        "ASDFGHJKL".split(""),
        "ZXCVBNM".split(""),
        ["DEL", " ", "CLR"]
      ];

      var profiles = [];
      var activeProfileId = null;
      var activeProfileName = "";
      var activeAvatar = "";
      var gateIndex = 0;
      var rows = [];
      var rowIndex = 0;
      var cardIndex = 0;
      var pageId = "home";
      var navIndex = 0;
      var focusZone = "content"; // nav | content | profile | keyboard
      var mode = "gate";
      var loadToken = 0;
      var searchQuery = "";
      var kbdRow = 0;
      var kbdCol = 0;
      var searchResults = [];
      var searchTimer = null;
      var searchFetchToken = 0;
      var kbdBuilt = false;

      function $(id) { return document.getElementById(id); }

      function xhrGet(url, cb) {
        var x = new XMLHttpRequest();
        x.open("GET", url, true);
        x.timeout = 14000;
        x.onreadystatechange = function () {
          if (x.readyState !== 4) return;
          if (x.status >= 200 && x.status < 300) {
            try { cb(null, JSON.parse(x.responseText || "{}")); }
            catch (e) { cb(e); }
          } else cb(new Error("http_" + x.status));
        };
        x.ontimeout = function () { cb(new Error("timeout")); };
        x.onerror = function () { cb(new Error("network")); };
        try { x.send(); } catch (e) { cb(e); }
      }

      function imgUrl(path, w) {
        if (!path) return "";
        if (path.indexOf("data:") === 0) return path;
        var size = w || 342;
        var abs = path;
        if (path.indexOf("http") === 0) {
          // Force poster size (continue often stores w500 / original).
          abs = path.replace(
            /image\\.tmdb\\.org\\/t\\/p\\/(?:original|w\\d+)\\//i,
            "image.tmdb.org/t/p/w" + size + "/"
          );
        } else if (path.indexOf("/") === 0) {
          abs = "https://image.tmdb.org/t/p/w" + size + path;
        } else {
          return path;
        }
        return "/tv/img?u=" + encodeURIComponent(abs);
      }

      function saveProfile(id) {
        activeProfileId = id;
        try { localStorage.setItem(PROFILE_KEY, id); } catch (e) {}
      }
      function loadSavedProfile() {
        try { return localStorage.getItem(PROFILE_KEY); } catch (e) { return null; }
      }
      function savePage(id) {
        pageId = id;
        try { localStorage.setItem(PAGE_KEY, id); } catch (e) {}
      }
      function loadSavedPage() {
        try {
          var v = localStorage.getItem(PAGE_KEY);
          for (var i = 0; i < NAV.length; i++) if (NAV[i].id === v) return v;
        } catch (e) {}
        return "home";
      }

      function show(id) {
        $("gate").className = id === "gate" ? "screen is-on" : "screen";
        $("home").className = id === "browse" ? "screen is-on" : "screen";
        mode = id;
      }

      function initialOf(name) {
        var s = String(name || "?").replace(/^\\s+|\\s+$/g, "");
        return (s.charAt(0) || "?").toUpperCase();
      }

      function profileQs() {
        return activeProfileId
          ? ("?profileId=" + encodeURIComponent(activeProfileId))
          : "";
      }

      function renderProfiles() {
        var ul = $("profiles");
        ul.innerHTML = "";
        if (!profiles.length) {
          $("gate-sub").innerHTML = "No profiles yet";
          $("gate-status").innerHTML = "Open OxideSync on your Mac and create a profile.";
          $("gate-status").className = "err";
          return;
        }
        $("gate-status").innerHTML = "";
        $("gate-status").className = "";
        for (var i = 0; i < profiles.length; i++) {
          var p = profiles[i];
          var li = document.createElement("li");
          if (i === gateIndex) li.className = "is-focus";
          var av = document.createElement("div");
          av.className = "avatar";
          var src = p.avatarUrl || p.avatarDataUrl || "";
          if (src) {
            var im = document.createElement("img");
            im.src = src; im.alt = "";
            av.appendChild(im);
          } else {
            var letter = document.createElement("div");
            letter.className = "letter";
            letter.innerHTML = "<span>" + initialOf(p.name) + "</span>";
            av.appendChild(letter);
          }
          var nm = document.createElement("div");
          nm.className = "pname";
          nm.appendChild(document.createTextNode(p.name || "Profile"));
          li.appendChild(av); li.appendChild(nm);
          ul.appendChild(li);
        }
      }

      function focusGate(i) {
        if (!profiles.length) return;
        if (i < 0) i = profiles.length - 1;
        if (i >= profiles.length) i = 0;
        gateIndex = i;
        var items = $("profiles").children;
        for (var n = 0; n < items.length; n++) {
          items[n].className = n === gateIndex ? "is-focus" : "";
        }
      }

      function setNavProfileUi() {
        $("who").innerHTML = activeProfileName || "";
        var el = $("nav-profile");
        el.innerHTML = "";
        el.className = "nav-profile" + (focusZone === "profile" ? " is-focus" : "");
        el.style.lineHeight = "";
        el.style.textAlign = "";
        el.style.fontSize = "";
        el.style.fontWeight = "";
        if (activeAvatar) {
          var im = document.createElement("img");
          im.src = activeAvatar; im.alt = "";
          el.appendChild(im);
        } else {
          el.appendChild(document.createTextNode(initialOf(activeProfileName)));
          el.style.lineHeight = "4.2vh";
          el.style.textAlign = "center";
          el.style.fontSize = "1.6vw";
          el.style.fontWeight = "700";
        }
      }

      function renderNav() {
        var ul = $("nav-tabs");
        ul.innerHTML = "";
        for (var i = 0; i < NAV.length; i++) {
          var li = document.createElement("li");
          var tab = document.createElement("span");
          tab.className = "nav-tab";
          if (NAV[i].id === pageId) tab.className += " is-active";
          if (focusZone === "nav" && i === navIndex) tab.className += " is-focus";
          tab.appendChild(document.createTextNode(NAV[i].label));
          li.appendChild(tab);
          ul.appendChild(li);
        }
        setNavProfileUi();
      }

      function pickProfile() {
        if (!profiles.length) return;
        var p = profiles[gateIndex];
        if (!p) return;
        saveProfile(p.id);
        activeProfileName = p.name || "Profile";
        activeAvatar = p.avatarUrl || p.avatarDataUrl || "";
        pageId = loadSavedPage();
        navIndex = 0;
        for (var i = 0; i < NAV.length; i++) {
          if (NAV[i].id === pageId) { navIndex = i; break; }
        }
        focusZone = "content";
        show("browse");
        renderNav();
        loadPage(pageId);
      }

      function posterSrc(item) {
        if (!item) return "";
        return (
          item.poster_path ||
          item.poster ||
          item.poster_url ||
          item.image ||
          ""
        );
      }

      function posterCard(item) {
        var media = item.media_type === "tv" ? "tv" : "movie";
        var title = item.title || item.name || "Title";
        var poster = posterSrc(item);
        var el = document.createElement("div");
        el.className = "card";
        var post = document.createElement("div");
        post.className = "poster";
        if (poster) {
          var im = document.createElement("img");
          // Always proxy TMDB / http posters (webOS often blocks direct image.tmdb.org).
          im.src = imgUrl(poster, 342);
          im.alt = "";
          post.appendChild(im);
        }
        var t = document.createElement("div");
        t.className = "title";
        t.appendChild(document.createTextNode(title));
        el.appendChild(post); el.appendChild(t);
        item.media_type = media;
        el._item = item;
        return el;
      }

      function currentKey() {
        var row = KBD_ROWS[kbdRow];
        if (!row || !row.length) return "";
        if (kbdCol < 0) kbdCol = 0;
        if (kbdCol >= row.length) kbdCol = row.length - 1;
        return row[kbdCol];
      }

      function keyLabel(key) {
        if (key === " ") return "Space";
        return key;
      }

      /** Keep focused row/card visible inside #rows (webOS 4 safe). */
      function scrollContentToFocus() {
        var box = $("rows");
        if (!box) return;
        if (focusZone === "keyboard") return;
        if (focusZone !== "content" || !rows.length) return;
        var row = rows[rowIndex];
        if (!row || !row.el) return;
        var cards = row.scroller.children;
        if (cards[cardIndex]) {
          var left = cards[cardIndex].offsetLeft - 60;
          row.scroller.scrollLeft = left > 0 ? left : 0;
        }
        var rowTop = row.el.offsetTop;
        var rowH = row.el.offsetHeight || 0;
        var viewH = box.clientHeight || 1;
        var target = rowTop - Math.floor(viewH * 0.18);
        if (target < 0) target = 0;
        // If row bottom would be clipped, nudge further.
        if (rowTop + rowH > box.scrollTop + viewH - 20) {
          target = rowTop + rowH - viewH + 40;
          if (target < 0) target = 0;
        }
        box.scrollTop = target;
      }

      function paintFocus() {
        renderNav();
        for (var r = 0; r < rows.length; r++) {
          var row = rows[r];
          var cards = row.scroller ? row.scroller.children : [];
          for (var c = 0; c < cards.length; c++) {
            var on = focusZone === "content" && r === rowIndex && c === cardIndex;
            cards[c].className = on ? "card is-focus" : "card";
          }
        }
        if (pageId === "search") {
          var qel = document.getElementById("search-query");
          if (qel) {
            qel.className = "search-query" + (searchQuery ? "" : " is-empty");
            qel.innerHTML = searchQuery ? searchQuery : "Type to search…";
          }
          var keys = document.getElementById("search-kbd");
          if (keys) {
            for (var r = 0; r < keys.children.length; r++) {
              var rowEl = keys.children[r];
              var rowKeys = KBD_ROWS[r] || [];
              for (var c = 0; c < rowEl.children.length; c++) {
                var key = rowKeys[c];
                var cls = "kbd-key";
                if (key === " ") cls += " is-space";
                else if (key === "DEL" || key === "CLR") cls += " is-wide";
                if (focusZone === "keyboard" && r === kbdRow && c === kbdCol) {
                  cls += " is-focus";
                }
                rowEl.children[c].className = cls;
              }
            }
          }
        }
        scrollContentToFocus();
      }

      function addRow(label, items) {
        if (!items || !items.length) return;
        var wrap = document.createElement("div");
        wrap.className = "row";
        var h = document.createElement("h2");
        h.appendChild(document.createTextNode(label));
        var scroller = document.createElement("div");
        scroller.className = "scroller";
        for (var i = 0; i < items.length; i++) {
          scroller.appendChild(posterCard(items[i]));
        }
        wrap.appendChild(h);
        wrap.appendChild(scroller);
        $("rows").appendChild(wrap);
        rows.push({ label: label, items: items, scroller: scroller, el: wrap });
      }

      function mapTmdb(list, mediaHint) {
        var out = [];
        var arr = (list && list.results) || list || [];
        for (var i = 0; i < arr.length && out.length < 20; i++) {
          var it = arr[i];
          if (!it || !it.id) continue;
          var mt = it.media_type || mediaHint || "movie";
          if (mt !== "movie" && mt !== "tv") continue;
          out.push({
            id: it.id,
            media_type: mt,
            title: it.title || it.name,
            name: it.name || it.title,
            poster_path: it.poster_path,
            contentKind: it._contentKind || null
          });
        }
        return out;
      }

      function mapContinue(data) {
        var items = (data && data.items) || data || [];
        var out = [];
        for (var i = 0; i < items.length && out.length < 16; i++) {
          var it = items[i];
          if (!it || !it.id) continue;
          out.push({
            id: it.id,
            media_type: it.media_type === "tv" ? "tv" : "movie",
            title: it.title || it.name,
            name: it.name || it.title,
            poster_path: it.poster_path || it.poster || null,
            poster_url: it.poster_url || null,
            season: it.season || it.s,
            episode: it.episode || it.e,
            currentTime: it.currentTime || it.t,
            contentKind: it.contentKind || null
          });
        }
        return out;
      }

      function mapBookmarks(data) {
        var items = (data && data.items) || [];
        var out = [];
        for (var i = 0; i < items.length && out.length < 24; i++) {
          var it = items[i];
          if (!it || !it.id) continue;
          out.push({
            id: it.id,
            media_type: it.media_type === "tv" ? "tv" : "movie",
            title: it.title || it.name,
            name: it.name || it.title,
            poster_path: it.poster_path || it.poster || null,
            poster_url: it.poster_url || null,
            season: it.season,
            episode: it.episode,
            currentTime: it.currentTime
          });
        }
        return out;
      }

      function setSearchDock(on) {
        var dock = $("search-dock");
        var box = $("rows");
        if (dock) dock.className = on ? "search-dock is-on" : "search-dock";
        if (box) {
          box.className = on ? "rows has-search-dock" : "rows";
        }
      }

      function finishPage(token, builtRows, hint, startZone) {
        if (token !== loadToken) return;
        $("rows").innerHTML = "";
        rows = [];
        for (var i = 0; i < builtRows.length; i++) {
          addRow(builtRows[i].label, builtRows[i].items);
        }
        rowIndex = 0;
        cardIndex = 0;
        focusZone = startZone || (pageId === "search" ? "keyboard" : "content");
        if (focusZone === "content" && !rows.length && pageId === "search") {
          focusZone = "keyboard";
        }
        $("rows").scrollTop = 0;
        paintFocus();
      }

      function loadPage(id) {
        savePage(id);
        for (var i = 0; i < NAV.length; i++) {
          if (NAV[i].id === id) navIndex = i;
        }
        renderNav();
        loadToken += 1;
        var token = loadToken;
        rows = [];
        $("rows").innerHTML = "";
        $("rows").scrollTop = 0;
        if (searchTimer) {
          clearTimeout(searchTimer);
          searchTimer = null;
        }
        setSearchDock(id === "search");
        if (id === "home") return loadHome(token);
        if (id === "movies") return loadMovies(token);
        if (id === "tv") return loadTv(token);
        if (id === "anime") return loadAnime(token);
        if (id === "search") return loadSearch(token);
        if (id === "bookmarks") return loadBookmarks(token);
        loadHome(token);
      }

      function loadHome(token) {
        var pending = 4;
        var continueItems = [], trending = [], tvPop = [], moviePop = [];
        function done() {
          pending -= 1;
          if (pending > 0) return;
          finishPage(token, [
            { label: "Continue", items: continueItems },
            { label: "Trending", items: trending },
            { label: "Popular TV", items: tvPop },
            { label: "Popular Movies", items: moviePop }
          ]);
        }
        xhrGet("/tv/continue" + profileQs(), function (err, data) {
          if (!err) continueItems = mapContinue(data);
          done();
        });
        xhrGet("/tv/tmdb?path=" + encodeURIComponent("/trending/all/week"), function (err, data) {
          if (!err) trending = mapTmdb(data); done();
        });
        xhrGet("/tv/tmdb?path=" + encodeURIComponent("/tv/popular"), function (err, data) {
          if (!err) tvPop = mapTmdb(data, "tv"); done();
        });
        xhrGet("/tv/tmdb?path=" + encodeURIComponent("/movie/popular"), function (err, data) {
          if (!err) moviePop = mapTmdb(data, "movie"); done();
        });
      }

      function loadMovies(token) {
        var pending = 3, popular = [], top = [], now = [];
        function done() {
          pending -= 1;
          if (pending > 0) return;
          finishPage(token, [
            { label: "Popular", items: popular },
            { label: "Top Rated", items: top },
            { label: "Now Playing", items: now }
          ]);
        }
        xhrGet("/tv/tmdb?path=" + encodeURIComponent("/movie/popular"), function (e, d) {
          if (!e) popular = mapTmdb(d, "movie"); done();
        });
        xhrGet("/tv/tmdb?path=" + encodeURIComponent("/movie/top_rated"), function (e, d) {
          if (!e) top = mapTmdb(d, "movie"); done();
        });
        xhrGet("/tv/tmdb?path=" + encodeURIComponent("/movie/now_playing"), function (e, d) {
          if (!e) now = mapTmdb(d, "movie"); done();
        });
      }

      function loadTv(token) {
        var pending = 3, popular = [], top = [], airing = [];
        function done() {
          pending -= 1;
          if (pending > 0) return;
          finishPage(token, [
            { label: "Popular", items: popular },
            { label: "Top Rated", items: top },
            { label: "On The Air", items: airing }
          ]);
        }
        xhrGet("/tv/tmdb?path=" + encodeURIComponent("/tv/popular"), function (e, d) {
          if (!e) popular = mapTmdb(d, "tv"); done();
        });
        xhrGet("/tv/tmdb?path=" + encodeURIComponent("/tv/top_rated"), function (e, d) {
          if (!e) top = mapTmdb(d, "tv"); done();
        });
        xhrGet("/tv/tmdb?path=" + encodeURIComponent("/tv/on_the_air"), function (e, d) {
          if (!e) airing = mapTmdb(d, "tv"); done();
        });
      }

      function loadAnime(token) {
        var pending = 3, tvAnime = [], movieAnime = [], trending = [];
        function done() {
          pending -= 1;
          if (pending > 0) return;
          var i;
          for (i = 0; i < tvAnime.length; i++) tvAnime[i].contentKind = "anime";
          for (i = 0; i < movieAnime.length; i++) movieAnime[i].contentKind = "anime";
          for (i = 0; i < trending.length; i++) trending[i].contentKind = "anime";
          finishPage(token, [
            { label: "Anime Series", items: tvAnime },
            { label: "Anime Movies", items: movieAnime },
            { label: "Trending Animation", items: trending }
          ]);
        }
        var tvPath = "/discover/tv?with_genres=16&with_original_language=ja&sort_by=popularity.desc";
        var moviePath = "/discover/movie?with_genres=16&with_original_language=ja&sort_by=popularity.desc";
        xhrGet("/tv/tmdb?path=" + encodeURIComponent(tvPath), function (e, d) {
          if (!e) tvAnime = mapTmdb(d, "tv"); done();
        });
        xhrGet("/tv/tmdb?path=" + encodeURIComponent(moviePath), function (e, d) {
          if (!e) movieAnime = mapTmdb(d, "movie"); done();
        });
        xhrGet("/tv/tmdb?path=" + encodeURIComponent("/discover/tv?with_genres=16&sort_by=popularity.desc"), function (e, d) {
          if (!e) trending = mapTmdb(d, "tv"); done();
        });
      }

      function loadBookmarks(token) {
        xhrGet("/tv/bookmarks" + profileQs(), function (err, data) {
          var items = err ? [] : mapBookmarks(data);
          finishPage(token, [{ label: "Your Bookmarks", items: items }]);
        });
      }

      function ensureKeyboardBuilt() {
        if (kbdBuilt) return;
        var kbd = $("search-kbd");
        if (!kbd) return;
        kbd.innerHTML = "";
        for (var r = 0; r < KBD_ROWS.length; r++) {
          var rowEl = document.createElement("div");
          rowEl.className = "kbd-row" + (r === KBD_ROWS.length - 1 ? " is-actions" : "");
          var rowKeys = KBD_ROWS[r];
          for (var c = 0; c < rowKeys.length; c++) {
            var key = rowKeys[c];
            var el = document.createElement("span");
            var cls = "kbd-key";
            if (key === " ") cls += " is-space";
            else if (key === "DEL" || key === "CLR") cls += " is-wide";
            el.className = cls;
            el.appendChild(document.createTextNode(keyLabel(key)));
            rowEl.appendChild(el);
          }
          kbd.appendChild(rowEl);
        }
        kbdBuilt = true;
      }

      function renderSearchResults(hint, keepFocus) {
        var prevZone = focusZone;
        var prevRow = rowIndex;
        var prevCard = cardIndex;
        var q = searchQuery.replace(/^\\s+|\\s+$/g, "");
        var built = [];
        if (searchResults.length) {
          built.push({
            label: q ? ('Results for "' + q + '"') : "Results",
            items: searchResults
          });
        }
        $("rows").innerHTML = "";
        rows = [];
        for (var i = 0; i < built.length; i++) {
          addRow(built[i].label, built[i].items);
        }
        if (keepFocus && rows.length && prevZone === "content") {
          focusZone = "content";
          rowIndex = Math.min(prevRow, rows.length - 1);
          cardIndex = Math.min(prevCard, rows[rowIndex].items.length - 1);
        } else if (!rows.length) {
          focusZone = "keyboard";
          rowIndex = 0;
          cardIndex = 0;
        } else if (!keepFocus) {
          focusZone = prevZone === "keyboard" ? "keyboard" : "content";
          rowIndex = 0;
          cardIndex = 0;
        }
        paintFocus();
      }

      function loadSearch(token) {
        // Rebuild so layout tweaks (QWERTY / Space) always show up.
        kbdBuilt = false;
        var kbd = $("search-kbd");
        if (kbd) kbd.innerHTML = "";
        ensureKeyboardBuilt();
        setSearchDock(true);
        kbdRow = 0;
        kbdCol = 0;
        if (searchQuery && searchResults.length) {
          finishPage(token, [{ label: "Results", items: searchResults }], "", "keyboard");
        } else {
          finishPage(token, [], "", "keyboard");
        }
        paintFocus();
      }

      function runSearch(opts) {
        opts = opts || {};
        var q = searchQuery.replace(/^\\s+|\\s+$/g, "");
        if (!q) {
          searchResults = [];
          if (pageId === "search") {
            renderSearchResults("", false);
          }
          return;
        }
        searchFetchToken += 1;
        var fetchId = searchFetchToken;
        var pageToken = loadToken;
        var path = "/search/multi?query=" + encodeURIComponent(q) + "&include_adult=false";
        xhrGet("/tv/tmdb?path=" + encodeURIComponent(path), function (err, data) {
          if (fetchId !== searchFetchToken || pageToken !== loadToken || pageId !== "search") {
            return;
          }
          searchResults = err ? [] : mapTmdb(data);
          renderSearchResults("", true);
        });
      }

      function scheduleLiveSearch() {
        if (searchTimer) clearTimeout(searchTimer);
        searchTimer = setTimeout(function () {
          searchTimer = null;
          runSearch({ silent: true });
        }, 280);
      }

      function activateKey() {
        var key = currentKey();
        if (key === "DEL") {
          searchQuery = searchQuery.slice(0, -1);
          scheduleLiveSearch();
        } else if (key === "CLR") {
          searchQuery = "";
          searchResults = [];
          if (searchTimer) {
            clearTimeout(searchTimer);
            searchTimer = null;
          }
          searchFetchToken += 1;
          renderSearchResults("Cleared · type to search", false);
          paintFocus();
          return;
        } else if (key === " ") {
          if (searchQuery.length < 48) searchQuery += " ";
          scheduleLiveSearch();
        } else if (key) {
          if (searchQuery.length < 48) searchQuery += key;
          scheduleLiveSearch();
        }
        paintFocus();
      }

      function playFocused() {
        if (mode !== "browse" || focusZone !== "content" || !rows.length) return;
        var row = rows[rowIndex];
        if (!row) return;
        var item = row.items[cardIndex];
        if (!item) return;
        var media = item.media_type === "tv" ? "tv" : "movie";
        var q = [
          "media=" + encodeURIComponent(media),
          "id=" + encodeURIComponent(String(item.id)),
          "s=" + encodeURIComponent(String(item.season || item.s || 1)),
          "e=" + encodeURIComponent(String(item.episode || item.e || 1))
        ];
        if (Number(item.currentTime || item.t || 0) >= 5) {
          q.push("t=" + encodeURIComponent(String(Math.floor(Number(item.currentTime || item.t)))));
        }
        if (item.title || item.name) {
          q.push("title=" + encodeURIComponent(String(item.title || item.name)));
        }
        if (item.contentKind === "anime" || pageId === "anime") {
          q.push("content=" + encodeURIComponent("anime"));
        }
        location.href = "/tv/watch?" + q.join("&");
      }

      function activateNav() {
        if (focusZone === "profile") {
          show("gate");
          renderProfiles();
          focusGate(gateIndex);
          return;
        }
        var next = NAV[navIndex];
        if (!next) return;
        if (next.id !== pageId) loadPage(next.id);
        else {
          focusZone = pageId === "search" ? "keyboard" : "content";
          paintFocus();
        }
      }

      function onKey(ev) {
        var key = ev.keyCode || ev.which;
        if (mode === "gate") {
          if (key === 37) { focusGate(gateIndex - 1); ev.preventDefault(); }
          else if (key === 39) { focusGate(gateIndex + 1); ev.preventDefault(); }
          else if (key === 13) { pickProfile(); ev.preventDefault(); }
          return;
        }

        if (key === 461 || key === 8 || key === 27) {
          if (focusZone === "content" || focusZone === "keyboard") {
            focusZone = "nav";
            paintFocus();
          } else {
            show("gate");
            renderProfiles();
            focusGate(gateIndex);
          }
          ev.preventDefault();
          return;
        }

        if (focusZone === "nav" || focusZone === "profile") {
          if (key === 37) {
            if (focusZone === "profile") {
              focusZone = "nav";
              navIndex = NAV.length - 1;
            } else if (navIndex > 0) navIndex -= 1;
            paintFocus();
            ev.preventDefault();
          } else if (key === 39) {
            if (focusZone === "nav" && navIndex < NAV.length - 1) navIndex += 1;
            else if (focusZone === "nav" && navIndex === NAV.length - 1) focusZone = "profile";
            paintFocus();
            ev.preventDefault();
          } else if (key === 40) {
            if (pageId === "search") focusZone = "keyboard";
            else if (rows.length) { focusZone = "content"; rowIndex = 0; cardIndex = 0; }
            paintFocus();
            ev.preventDefault();
          } else if (key === 13) {
            activateNav();
            ev.preventDefault();
          }
          return;
        }

        if (focusZone === "keyboard") {
          var rowKeys = KBD_ROWS[kbdRow] || [];
          if (key === 37) {
            kbdCol = kbdCol > 0 ? kbdCol - 1 : rowKeys.length - 1;
            paintFocus(); ev.preventDefault();
          } else if (key === 39) {
            kbdCol = kbdCol < rowKeys.length - 1 ? kbdCol + 1 : 0;
            paintFocus(); ev.preventDefault();
          } else if (key === 38) {
            // ↑ from top letter row → results (movie section) above the dock.
            if (kbdRow <= 0) {
              if (pageId === "search" && rows.length) {
                focusZone = "content";
                rowIndex = rows.length - 1;
                cardIndex = Math.min(
                  cardIndex,
                  Math.max(0, rows[rowIndex].items.length - 1)
                );
              } else {
                focusZone = "nav";
              }
            } else {
              kbdRow -= 1;
              var prev = KBD_ROWS[kbdRow] || [];
              if (kbdCol >= prev.length) kbdCol = prev.length - 1;
            }
            paintFocus(); ev.preventDefault();
          } else if (key === 40) {
            if (kbdRow < KBD_ROWS.length - 1) {
              kbdRow += 1;
              var next = KBD_ROWS[kbdRow] || [];
              if (kbdCol >= next.length) kbdCol = next.length - 1;
              paintFocus();
            }
            ev.preventDefault();
          } else if (key === 13) {
            activateKey();
            ev.preventDefault();
          }
          return;
        }

        // content
        if (!rows.length) {
          if (key === 38) {
            focusZone = "nav";
            paintFocus();
            ev.preventDefault();
          } else if (key === 40 && pageId === "search") {
            focusZone = "keyboard";
            kbdRow = 0;
            paintFocus();
            ev.preventDefault();
          }
          return;
        }
        if (key === 38) {
          if (rowIndex === 0) {
            focusZone = "nav";
            paintFocus();
          } else {
            rowIndex -= 1;
            cardIndex = Math.min(cardIndex, rows[rowIndex].items.length - 1);
            paintFocus();
          }
          ev.preventDefault();
        } else if (key === 40) {
          if (rowIndex < rows.length - 1) {
            rowIndex += 1;
            cardIndex = Math.min(cardIndex, rows[rowIndex].items.length - 1);
            paintFocus();
          } else if (pageId === "search") {
            // ↓ past last results → top of keyboard (letters under the movies).
            focusZone = "keyboard";
            kbdRow = 0;
            if (kbdCol >= KBD_ROWS[0].length) kbdCol = KBD_ROWS[0].length - 1;
            paintFocus();
          }
          ev.preventDefault();
        } else if (key === 37) {
          cardIndex = cardIndex > 0 ? cardIndex - 1 : 0;
          paintFocus();
          ev.preventDefault();
        } else if (key === 39) {
          var max = rows[rowIndex].items.length - 1;
          cardIndex = cardIndex < max ? cardIndex + 1 : max;
          paintFocus();
          ev.preventDefault();
        } else if (key === 13) {
          playFocused();
          ev.preventDefault();
        }
      }

      function boot() {
        document.addEventListener("keydown", onKey, true);
        xhrGet("/tv/profiles", function (err, data) {
          if (err) {
            $("gate-status").innerHTML = "Could not reach Mac profiles (" + err.message + ")";
            $("gate-status").className = "err";
            return;
          }
          profiles = [];
          var list = (data && data.profiles) || [];
          for (var i = 0; i < list.length; i++) {
            var p = list[i];
            if (!p || !p.id) continue;
            profiles.push({
              id: p.id,
              name: p.name || "Profile",
              avatarUrl: p.avatarUrl || "",
              avatarDataUrl: p.avatarDataUrl || ""
            });
          }
          var saved = loadSavedProfile();
          gateIndex = 0;
          if (saved) {
            for (var j = 0; j < profiles.length; j++) {
              if (profiles[j].id === saved) { gateIndex = j; break; }
            }
          }
          renderProfiles();
          focusGate(gateIndex);
        });
      }

      boot();
    })();
  </script>
</body>
</html>`;
}
