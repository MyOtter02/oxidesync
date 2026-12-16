"use strict";(self.webpackChunk_N_E=self.webpackChunk_N_E||[]).push([[912],{9912:(e,o,t)=>{t.d(o,{C:()=>u,C9:()=>g,D:()=>m,Gx:()=>c,N1:()=>n,ZP:()=>f,Zu:()=>b,pushThemeToProxy:()=>h,readStoredUserCss:()=>p,y6:()=>x});var a=t(5704);let r="oxidesync_user_css_v1",s={desktop:"oxidesync_user_css_desktop_v1",tv:"oxidesync_user_css_tv_v1"},l="oxidesync_theme_v1",i="oxide-user-styles";function n(){if("1"===a.env.NEXT_PUBLIC_DESKTOP)return"desktop";if(window.__OXIDE_TV__||document.documentElement.classList.contains("webos-tv"))return"tv";try{if("1"===sessionStorage.getItem("oxide_tv"))return"tv"}catch{}return/(?:^|[?&])tv=1(?:&|$)/.test(window.location.search)?"tv":"desktop"}function d(){let e=arguments.length>0&&void 0!==arguments[0]?arguments[0]:n();return s[e]}let c={repo:"https://github.com/WonderWeasel01/oxidesync",globalsCss:"https://github.com/WonderWeasel01/oxidesync/blob/main/frontend/app/globals.css",components:"https://github.com/WonderWeasel01/oxidesync/tree/main/frontend/components",tailwind:"https://github.com/WonderWeasel01/oxidesync/blob/main/frontend/tailwind.config.ts",themes:"https://github.com/WonderWeasel01/oxidesync/tree/main/themes",contribute:"https://github.com/WonderWeasel01/oxidesync/blob/main/themes/guides/CONTRIBUTING.md"},x=[{title:"Design tokens (colors)",selectors:[":root / --ox-bg, --ox-surface, --ox-accent, --ox-text, --ox-border, …","Tailwind: bg-surface, text-accent, border-accent, shadow-cyber-glow"],note:"Color tokens restyle every place that already uses them."},{title:"Layout & sizes",selectors:["--ox-radius, --ox-btn-radius, --ox-poster-radius, --ox-card-gap","--ox-hero-min-h, --ox-hero-min-h-md, --ox-card-w, --ox-card-w-md","--ox-title-panel-max, --ox-title-poster-w, --ox-player-radius","--ox-nav-layout: sidebar, --ox-sidebar-w (left navbar)"],note:"Change heights, widths, gaps, radii, and bottom-dock vs left sidebar."},{title:"Top navbar + sidebar drawer",selectors:[".solo-topbar, .solo-top-menu, .solo-brand-text, .solo-top-search",'html[data-ox-nav="sidebar"] .solo-dock (drawer via hamburger)',".solo-dock-brand-desktop, .solo-dock-primary, .solo-sidebar-scrim"],note:"Set --ox-nav-layout: sidebar for top bar + hamburger drawer."},{title:"Library (solo)",selectors:[".solo-shell, .solo-page, .solo-hero, .solo-hero-fade, .solo-hero-dot",".solo-card, .solo-poster, .solo-row-title, .solo-dock, .solo-topbar",".solo-btn-primary, .solo-btn-secondary, .solo-chip, .solo-search"]},{title:"Modals & title detail",selectors:[".solo-title-overlay, .solo-title-panel, .solo-title-hero, .solo-title-fade",".solo-title-poster, .solo-title-heading, .solo-title-kicker, .solo-title-actions",".solo-settings-panel, --ox-modal-overlay, --ox-title-panel-bg"],note:"Title modal, full title page, settings chrome."},{title:"Player & episodes",selectors:[".solo-watch-stage, .solo-player, .solo-watch-controls, .player-seek",".solo-episode, .solo-episode.is-active, .solo-watch-chip","--ox-player-radius, --ox-player-controls-radius, --ox-episode-active"]},{title:"Watch party",selectors:[".cyber-page-bg, .cyber-window, .cyber-window-dark, .cyber-btn",".cyber-panel-dark, .cyber-input, .solo-party-launcher"]},{title:"data-oxide hooks (hide / restyle)",selectors:['[data-oxide="play"]','[data-oxide="share-party"]','[data-oxide="play-tv"]','[data-oxide="trailer"]','[data-oxide="bookmark"]','[data-oxide="settings"]','[data-oxide="party"]','[data-oxide="proxy"]','[data-oxide="info"]','[data-oxide="search"]','[data-oxide="more-info"]','[data-oxide="back-to-room"]'],note:"Stable attributes on key controls. Any .solo-* / .cyber-* class is fair game — treat the UI like your own app."}],u=`/*
 * Oxidesync — full UI stylesheet (local override)
 *
 * Treat the app like yours: colors, sizes, modals, player, rails, dock.
 * Same surface as frontend/app/globals.css + any .solo-* / .cyber-* /
 * [data-oxide] selector. !important wins when you need it.
 *
 * Source: https://github.com/WonderWeasel01/oxidesync
 */

:root {
  /* Colors */
  --ox-bg: #000000;
  --ox-surface: #0a0a0a;
  --ox-surface-raised: #121212;
  --ox-surface-overlay: #1a1a1a;
  --ox-panel: #0e0e0e;
  --ox-accent: #ff5f7e;
  --ox-accent-hover: #ff7a93;
  --ox-accent-glow: #ff8fa6;
  --ox-accent-soft: #ffb3c1;
  --ox-accent-bright: #ff4d6d;
  --ox-text: #ffffff;
  --ox-text-muted: #999999;
  --ox-border: #2a2a2a;

  /* Sizes / chrome */
  --ox-radius: 0.375rem;
  --ox-btn-radius: 0.5rem;
  --ox-hero-min-h: clamp(360px, 62vw, 520px);
  --ox-hero-min-h-md: clamp(560px, 78vh, 820px);
  --ox-card-w: clamp(8.5rem, 16vw, 11rem);
  --ox-card-w-md: clamp(9rem, 12vw, 11.5rem);
  --ox-card-gap: 0.65rem;
  --ox-poster-radius: 0.4rem;
  --ox-title-panel-max: 64rem;
  --ox-title-panel-radius: 0.5rem;
  --ox-title-poster-w: 11rem;
  --ox-player-radius: 0.4rem;
  --ox-modal-overlay: rgb(0 0 0 / 0.82);
  --ox-nav-layout: sidebar;
  --ox-sidebar-w: 15.5rem;
  --cyber-blue: var(--ox-accent);
}

/* Examples — uncomment / edit freely
.solo-title-panel { background: #000; border: 0; }
.solo-player { border-radius: 0; }
.solo-btn-primary { background: #fff; color: #000; }
.solo-episode.is-active { border-color: var(--ox-accent); }
[data-oxide="share-party"] { display: none !important; }
*/
`,b=[{id:"tokens",label:"Colors + sizes",css:`:root {
  --ox-bg: #000000;
  --ox-bg-rgb: 0 0 0;
  --ox-surface: #0a0a0a;
  --ox-surface-rgb: 10 10 10;
  --ox-surface-raised: #121212;
  --ox-surface-raised-rgb: 18 18 18;
  --ox-surface-overlay: #1a1a1a;
  --ox-surface-overlay-rgb: 26 26 26;
  --ox-panel: #0e0e0e;
  --ox-panel-rgb: 14 14 14;
  --ox-accent: #ff5f7e;
  --ox-accent-rgb: 255 95 126;
  --ox-accent-hover: #ff7a93;
  --ox-accent-hover-rgb: 255 122 147;
  --ox-accent-glow: #ff8fa6;
  --ox-accent-glow-rgb: 255 143 166;
  --ox-accent-soft: #ffb3c1;
  --ox-accent-soft-rgb: 255 179 193;
  --ox-accent-bright: #ff4d6d;
  --ox-accent-bright-rgb: 255 77 109;
  --ox-text: #ffffff;
  --ox-text-rgb: 255 255 255;
  --ox-text-muted: #999999;
  --ox-text-muted-rgb: 153 153 153;
  --ox-border: #2a2a2a;
  --ox-border-rgb: 42 42 42;
  --ox-radius: 0.375rem;
  --ox-btn-radius: 0.5rem;
  --ox-hero-min-h: clamp(360px, 62vw, 520px);
  --ox-hero-min-h-md: clamp(560px, 78vh, 820px);
  --ox-card-w: clamp(8.5rem, 16vw, 11rem);
  --ox-card-w-md: clamp(9rem, 12vw, 11.5rem);
  --ox-card-gap: 0.65rem;
  --ox-poster-radius: 0.4rem;
  --ox-title-panel-max: 64rem;
  --ox-title-poster-w: 11rem;
  --ox-player-radius: 0.4rem;
  --ox-modal-overlay: rgb(0 0 0 / 0.82);
  --cyber-blue: var(--ox-accent);
}`},{id:"buttons",label:"Buttons",css:`.solo-btn-primary {
  background: #fff;
  color: #000;
  border-color: transparent;
  box-shadow: none;
}
.solo-btn-primary:hover:not(:disabled) {
  background: #f2f2f2;
  box-shadow: none;
}
.solo-btn-secondary {
  background: #1a1a1a;
  border-color: #2a2a2a;
}
.cyber-btn {
  border-radius: var(--ox-btn-radius);
}`},{id:"library",label:"Hero + rails",css:`.solo-hero-bg.is-active { opacity: 0.88; }
.solo-hero-dot {
  width: 1.15rem;
  height: 0.16rem;
  border-radius: 999px;
}
.solo-hero-dot.is-active { width: 1.9rem; background: #fff; }
.solo-row-title::before {
  content: "";
  display: inline-block;
  width: 0.18rem;
  height: 1em;
  margin-right: 0.55rem;
  background: var(--ox-accent);
  border-radius: 999px;
}
.solo-poster { border-radius: var(--ox-poster-radius); box-shadow: none; }`},{id:"modals",label:"Modals / title",css:`.solo-title-overlay { background: var(--ox-modal-overlay); }
.solo-title-panel {
  background: #000;
  border: 0;
  border-radius: var(--ox-title-panel-radius, 0.5rem);
  box-shadow: none;
  max-width: var(--ox-title-panel-max);
}
.solo-title-poster { width: var(--ox-title-poster-w); }
.solo-title-kicker .solo-hero-tag {
  padding: 0.22rem 0.55rem;
  margin: 0 0.4rem 0.35rem 0;
  border-radius: 0.3rem;
  background: var(--ox-accent);
  color: #fff;
  font-size: 0.72rem;
  font-weight: 700;
}
.solo-title-kicker .solo-hero-tag-sep { display: none; }
.solo-settings-panel {
  background: #0a0a0a;
  border-color: #1f1f1f;
  border-radius: var(--ox-radius);
}`},{id:"player",label:"Player + episodes",css:`.solo-player {
  border: 0;
  border-radius: var(--ox-player-radius);
  background: #000;
}
.solo-watch-controls {
  background: #0a0a0a;
  border-radius: var(--ox-player-controls-radius, 0.4rem);
}
.player-seek { --seek-fill: var(--ox-accent); }
.solo-episode {
  border-radius: var(--ox-radius);
  background: #0e0e0e;
}
.solo-episode.is-active {
  border-color: var(--ox-accent);
  background: rgb(var(--ox-accent-rgb) / 0.12);
  box-shadow: inset 3px 0 0 var(--ox-accent);
}`},{id:"sidebar",label:"Left sidebar nav",css:`:root {
  --ox-nav-layout: sidebar;
  --ox-sidebar-w: 15.5rem;
}
html[data-ox-nav="sidebar"] .solo-dock-surface {
  background: #000;
  border-right: 1px solid #1f1f1f;
}
html[data-ox-nav="sidebar"] .solo-dock-item.is-active {
  background: #1a1a1a;
}`},{id:"party",label:"Watch party",css:`.cyber-page-bg {
  background-color: var(--ox-bg);
}
.cyber-window-dark,
.solo-party-launcher .cyber-window-dark {
  border-radius: var(--ox-radius);
  background: #0a0a0a;
}
.cyber-panel-dark {
  background: var(--ox-panel);
}`},{id:"hide-play",label:"Hide Play",css:'[data-oxide="play"] { display: none !important; }'},{id:"hide-share",label:"Hide Share party",css:'[data-oxide="share-party"] { display: none !important; }'},{id:"hide-tv",label:"Hide Play on TV",css:'[data-oxide="play-tv"] { display: none !important; }'},{id:"hide-chrome",label:"Hide top chrome",css:`[data-oxide="party"],
[data-oxide="proxy"],
[data-oxide="settings"] {
  display: none !important;
}`}];function p(){let e=arguments.length>0&&void 0!==arguments[0]?arguments[0]:n();try{let t=d(e),a=localStorage.getItem(t);if(null!=a)return a;let i=function(){try{let e=localStorage.getItem(r);if(null!=e){for(let o of Object.values(s))null==localStorage.getItem(o)&&localStorage.setItem(o,e);return e}let o=localStorage.getItem(l);if(!o)return null;let t=function(e){try{let o=JSON.parse(e),t=o.colors;if(!t)return null;let a=["/* Migrated from previous Theme color picker */",":root {"];for(let[e,o]of Object.entries({bg:"--ox-bg",surface:"--ox-surface",surfaceRaised:"--ox-surface-raised",surfaceOverlay:"--ox-surface-overlay",panel:"--ox-panel",accent:"--ox-accent",accentHover:"--ox-accent-hover",accentGlow:"--ox-accent-glow",accentSoft:"--ox-accent-soft",accentBright:"--ox-accent-bright",text:"--ox-text",textMuted:"--ox-text-muted",border:"--ox-border"}))t[e]&&a.push(`  ${o}: ${t[e]};`);if("number"==typeof o.radius&&a.push(`  --ox-radius: ${o.radius}rem;`),"number"==typeof o.pill){let e=o.pill,t="number"==typeof o.radius?o.radius:1;a.push(e>=.95?"  --ox-btn-radius: 999px;":`  --ox-btn-radius: ${Math.max(.15,t*e)}rem;`)}return t.accent&&a.push(`  --cyber-blue: ${t.accent};`),a.push("}",""),a.join("\n")}catch{return null}}(o);if(!t)return null;for(let e of(localStorage.setItem(r,t),Object.values(s)))null==localStorage.getItem(e)&&localStorage.setItem(e,t);return localStorage.removeItem(l),t}catch{return null}}();if(null!=i){var o;return null!=(o=localStorage.getItem(t))?o:i}return""}catch{return""}}function m(e){if("undefined"==typeof document)return;let o=document.getElementById(i);o||((o=document.createElement("style")).id=i,document.documentElement.appendChild(o)),o.textContent=e,function(e){if("undefined"==typeof document)return;let o=document.documentElement;/--ox-nav-layout\s*:\s*sidebar\b/i.test(e)?o.setAttribute("data-ox-nav","sidebar"):o.removeAttribute("data-ox-nav")}(e),window.dispatchEvent(new CustomEvent("oxide-user-css-changed",{detail:{css:e}}))}async function h(e){try{var o,a,r,s;let{resolveTvProxyOrigin:l}=await Promise.resolve().then(t.bind(t,2165)),i=await l();if(!i)return!1;let n=null!=(r=null!=(a=null!=(o=null==e?void 0:e.css)?o:p("desktop"))?a:p())?r:"",{accent:d,accentHover:c}=function(e){let o=e.match(/--ox-accent\s*:\s*([^;]+)/i),t=e.match(/--ox-accent-hover\s*:\s*([^;]+)/i),a=((null==o?void 0:o[1])||"").trim(),r=((null==t?void 0:t[1])||"").trim(),s=e=>/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(e);return{accent:s(a)?a:"#2b50c0",accentHover:s(r)?r:null}}(n);return(await fetch(`${i}/tv/theme`,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({accent:d,accentHover:c,themeId:null!=(s=null==e?void 0:e.themeId)?s:null}),cache:"no-store",keepalive:!0})).ok}catch{return!1}}function f(e){let o=arguments.length>1&&void 0!==arguments[1]?arguments[1]:n();!function(e){let o=arguments.length>1&&void 0!==arguments[1]?arguments[1]:n();try{localStorage.setItem(d(o),e),o===n()&&localStorage.setItem(r,e)}catch{}}(e,o),o===n()&&m(e),("desktop"===o||"desktop"===n())&&h({css:e})}function g(){let e=arguments.length>0&&void 0!==arguments[0]?arguments[0]:n();f("",e)}}}]);