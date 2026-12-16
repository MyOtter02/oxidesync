"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { AppLink } from "@/components/AppLink";
import { AppLogo } from "@/components/AppLogo";
import { useTvMode } from "@/hooks/useTvMode";
import { subscribeBookmarks } from "@/lib/soloBookmarks";
import {
  focusTvNavHome,
  focusTvPageStart,
  scrollTvShellToTop,
} from "@/lib/tvFocus";

import { isDesktopApp } from "@/lib/desktop";
import {
  openDesktopSettings,
  resolveDesktopSettingsIntegration,
  resolveDesktopSettingsTab,
  type OpenDesktopSettingsDetail,
  type ResolvedDesktopSettingsTab,
} from "@/lib/desktopSettings";
import type { IntegrationId } from "@/lib/integrations";
import { navigateBackToPartyRoom } from "@/lib/navigate";
import {
  clearPartyPickSession,
  getPartyPickSession,
  subscribePartyPickSession,
  type PartyPickSession,
} from "@/lib/partyRoomSession";
import {
  fetchTvProxyStatus,
  startTvProxy,
  type TvProxyStatus,
} from "@/lib/tvProxy";

import { ProfileAvatar } from "@/components/profiles/ProfileAvatar";
import { ProfilePicker } from "@/components/profiles/ProfilePicker";
import {
  getActiveProfile,
  signOutProfile,
  subscribeProfiles,
  type UserProfile,
} from "@/lib/profiles";
import { SoloBottomNav, type SoloTab } from "./SoloBottomNav";
import { SoloDesktopSettings } from "./SoloDesktopSettings";
import { IconMenu, IconParty, IconSettings } from "./SoloIcons";
import { SoloPartyLauncher } from "./SoloPartyLauncher";
import { SoloSearch } from "./SoloSearch";
import { SoloStreamInfo } from "./SoloStreamInfo";
import { SoloTvCastBar } from "./SoloTvCastBar";
import { TitleDetailProvider, useTitleDetail } from "./TitleDetailContext";

/** Drop VPN / dead LAN avatar URLs so the dock falls back to initials. */
function dockAvatarUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  if (url.startsWith("data:") || url.startsWith("blob:")) return url;
  if (/^https?:\/\/172\.(1[6-9]|2\d|3[0-1])\./i.test(url)) return null;
  return url;
}

interface SoloShellProps {
  active: SoloTab;
  children: ReactNode;
  overlayHeader?: boolean;
  /** Stay on page: dock switches tabs instead of navigating. */
  onSelectTab?: (tab: SoloTab) => void;
  /** Party catalog overlay: themed banner with local back (no route change). */
  partyPickBanner?: {
    onBack: () => void;
    hasVideo?: boolean;
    backLabel?: string;
  };
}

export function SoloShell({
  active,
  children,
  overlayHeader = false,
  onSelectTab,
  partyPickBanner,
}: SoloShellProps) {
  return (
    <TitleDetailProvider>
      <SoloShellInner
        active={active}
        overlayHeader={overlayHeader}
        onSelectTab={onSelectTab}
        partyPickBanner={partyPickBanner}
      >
        {children}
      </SoloShellInner>
    </TitleDetailProvider>
  );
}

function SoloShellInner({
  active,
  children,
  overlayHeader = false,
  onSelectTab,
  partyPickBanner,
}: SoloShellProps) {
  const tv = useTvMode();
  const desktop =
    !tv && (isDesktopApp() || process.env.NEXT_PUBLIC_DESKTOP === "1");
  /* Party catalog overlay should match desktop chrome even in the browser. */
  const chromeDesktop = desktop || Boolean(partyPickBanner);
  const { open: titleOpen } = useTitleDetail();
  const [searchOpen, setSearchOpen] = useState(false);
  const [streamInfoOpen, setStreamInfoOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] =
    useState<ResolvedDesktopSettingsTab>("integrations");
  const [settingsIntegration, setSettingsIntegration] =
    useState<IntegrationId | null>(null);
  const [partyOpen, setPartyOpen] = useState(false);
  const [partyMode, setPartyMode] = useState<"start" | "join">("start");
  const [partyMenuOpen, setPartyMenuOpen] = useState(false);
  const [party, setParty] = useState<PartyPickSession | null>(null);
  const [proxy, setProxy] = useState<TvProxyStatus | null>(null);
  const [proxyBusy, setProxyBusy] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileSwitchOpen, setProfileSwitchOpen] = useState(false);
  // On TV home, menu starts hidden. On other TV pages, show top dock.
  const [navOpen, setNavOpen] = useState(false);

  useEffect(() => {
    const sync = () => setProfile(getActiveProfile());
    sync();
    return subscribeProfiles(sync);
  }, []);

  useEffect(() => {
    const sync = () => setParty(getPartyPickSession());
    sync();
    return subscribePartyPickSession(sync);
  }, []);

  useEffect(() => {
    if (!desktop) return;
    const openSettings = (e: Event) => {
      const detail = (e as CustomEvent<OpenDesktopSettingsDetail>).detail;
      setSettingsTab(resolveDesktopSettingsTab(detail?.tab));
      setSettingsIntegration(resolveDesktopSettingsIntegration(detail));
      setSettingsOpen(true);
    };
    window.addEventListener("oxide-open-settings", openSettings);
    return () =>
      window.removeEventListener("oxide-open-settings", openSettings);
  }, [desktop]);

  useEffect(() => {
    if (!desktop) return;
    let cancelled = false;
    const sync = async () => {
      try {
        const next = await fetchTvProxyStatus();
        if (!cancelled) setProxy(next);
      } catch {
        if (!cancelled) {
          setProxy({
            running: false,
            port: 3005,
            lan_ip: "",
            origin: "",
            error: "unreachable",
            script_found: false,
          });
        }
      }
    };
    void sync();
    const id = window.setInterval(() => void sync(), 5000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [desktop]);

  useEffect(() => {
    if (!partyMenuOpen) return;
    const onDoc = (e: MouseEvent) => {
      const t = e.target as HTMLElement | null;
      if (t?.closest?.(".solo-top-party")) return;
      setPartyMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPartyMenuOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      window.removeEventListener("keydown", onKey);
    };
  }, [partyMenuOpen]);
  const navRef = useRef<HTMLElement | null>(null);
  const hideTimer = useRef<number | null>(null);
  const pendingNavFocus = useRef(false);

  const [sidebarNav, setSidebarNav] = useState(() =>
    typeof document !== "undefined"
      ? document.documentElement.getAttribute("data-ox-nav") === "sidebar"
      : false
  );

  useEffect(() => {
    const readSidebar = () =>
      document.documentElement.getAttribute("data-ox-nav") === "sidebar";
    const syncSidebar = () => {
      const next = readSidebar();
      setSidebarNav(next);
      if (!tv) setNavOpen(!next);
    };
    syncSidebar();
    window.addEventListener("oxide-user-css-changed", syncSidebar);
    return () => window.removeEventListener("oxide-user-css-changed", syncSidebar);
  }, [tv]);

  useEffect(() => {
    if (!tv) return;
    setNavOpen(!overlayHeader);
  }, [tv, overlayHeader]);

  // Keep bookmarks in sync with the Mac TV proxy (desktop ↔ TV).
  useEffect(() => subscribeBookmarks(() => {}), []);

  const openNav = useCallback(() => {
    if (hideTimer.current) {
      window.clearTimeout(hideTimer.current);
      hideTimer.current = null;
    }
    setNavOpen(true);
  }, []);

  const closeNav = useCallback(() => {
    if (tv && !overlayHeader) return;
    if (!tv && !sidebarNav) return;
    setNavOpen(false);
  }, [tv, overlayHeader, sidebarNav]);

  const toggleNav = useCallback(() => {
    setNavOpen((v) => !v);
  }, []);

  // After React paints the open dock, land remote focus on Home.
  useEffect(() => {
    if (!navOpen || !pendingNavFocus.current) return;
    pendingNavFocus.current = false;
    let tries = 0;
    const tryFocus = () => {
      if (focusTvNavHome()) return;
      if (tries++ < 16) window.setTimeout(tryFocus, 32);
    };
    window.requestAnimationFrame(() => window.setTimeout(tryFocus, 0));
  }, [navOpen]);

  const focusPageStart = useCallback(() => {
    window.requestAnimationFrame(() => {
      focusTvPageStart();
    });
  }, []);

  useEffect(() => {
    if (!tv || !overlayHeader) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (searchOpen || titleOpen) return;
      if (e.key === "ArrowDown" && navOpen) {
        const inNav = Boolean(
          document.activeElement?.closest?.(".solo-dock")
        );
        if (inNav) {
          e.preventDefault();
          closeNav();
          focusPageStart();
        }
      }
    };

    const onOpenNav = () => {
      if (searchOpen || titleOpen) return;
      scrollTvShellToTop();
      pendingNavFocus.current = true;
      openNav();
      // If dock was already open, effect may not re-run — focus now.
      if (navOpen) {
        pendingNavFocus.current = false;
        focusTvNavHome();
      }
    };

    const onCloseNav = () => {
      closeNav();
    };

    window.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("oxide-tv-open-nav", onOpenNav);
    document.addEventListener("oxide-tv-close-nav", onCloseNav);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("oxide-tv-open-nav", onOpenNav);
      document.removeEventListener("oxide-tv-close-nav", onCloseNav);
    };
  }, [
    tv,
    overlayHeader,
    navOpen,
    searchOpen,
    titleOpen,
    openNav,
    closeNav,
    focusPageStart,
  ]);

  const onNavBlur = () => {
    if (!tv || !overlayHeader) return;
    if (hideTimer.current) window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => {
      const inNav = Boolean(document.activeElement?.closest?.(".solo-dock"));
      if (!inNav) closeNav();
    }, 180);
  };

  return (
    <div
      className={`solo-shell ${overlayHeader ? "" : "solo-shell-solid"} ${
        tv ? "solo-shell-tv" : ""
      }`}
    >
      {(partyPickBanner || (party && !tv)) && (
        <div className="solo-party-banner" role="status">
          <span className="solo-party-banner-text">
            {partyPickBanner?.hasVideo
              ? "Browsing catalog · playback continues in the corner"
              : "Picking for watch party · titles add to the queue"}
          </span>
          <button
            type="button"
            className="solo-party-banner-btn"
            onClick={() => {
              if (partyPickBanner) {
                partyPickBanner.onBack();
                return;
              }
              if (party) navigateBackToPartyRoom(party);
            }}
          >
            {partyPickBanner?.backLabel ?? "Back to room"}
          </button>
          {!partyPickBanner && (
            <button
              type="button"
              className="solo-party-banner-btn solo-party-banner-btn-muted"
              onClick={() => clearPartyPickSession()}
            >
              Cancel
            </button>
          )}
        </div>
      )}
      {!tv && (
        <header
          className={`solo-topbar ${overlayHeader ? "" : "solo-topbar-solid"} ${
            chromeDesktop ? "solo-topbar-desktop solo-topbar-cyber" : ""
          }`}
        >
          <div className="solo-topbar-left">
            {chromeDesktop && sidebarNav ? (
              <button
                type="button"
                className="solo-top-menu"
                data-oxide="menu"
                title={navOpen ? "Close menu" : "Open menu"}
                aria-label={navOpen ? "Close menu" : "Open menu"}
                aria-expanded={navOpen}
                aria-controls="solo-main-nav"
                onClick={() => {
                  setPartyMenuOpen(false);
                  toggleNav();
                }}
              >
                <IconMenu />
              </button>
            ) : null}
            {onSelectTab ? (
              <button
                type="button"
                className="solo-brand"
                title={chromeDesktop ? "Oxidesync" : "OxideSolo"}
                aria-label={chromeDesktop ? "Oxidesync home" : "OxideSolo home"}
                onClick={() => onSelectTab("home")}
              >
                <AppLogo
                  variant="full"
                  size={chromeDesktop ? (sidebarNav ? 30 : 34) : 28}
                  className={`solo-brand-logo${
                    sidebarNav
                      ? " solo-brand-logo-wordmark"
                      : " solo-brand-logo-wordmark solo-brand-logo-cyber"
                  }`}
                />
              </button>
            ) : (
              <AppLink
                href="/solo/"
                className="solo-brand"
                title={chromeDesktop ? "Oxidesync" : "OxideSolo"}
                aria-label={chromeDesktop ? "Oxidesync home" : "OxideSolo home"}
              >
                <AppLogo
                  variant="full"
                  size={chromeDesktop ? (sidebarNav ? 30 : 34) : 28}
                  className={`solo-brand-logo${
                    sidebarNav
                      ? " solo-brand-logo-wordmark"
                      : " solo-brand-logo-wordmark solo-brand-logo-cyber"
                  }`}
                />
              </AppLink>
            )}
          </div>
          {/* Default uses dock Find; Pastel/sidebar keeps top search. */}
          {sidebarNav || !chromeDesktop ? (
            <button
              type="button"
              className="solo-top-search"
              data-oxide="search"
              onClick={() => {
                setPartyMenuOpen(false);
                setSearchOpen(true);
              }}
            >
              <span className="solo-top-search-label">
                {chromeDesktop
                  ? "Search anime (Ctrl+S for Quick Access)..."
                  : "What do you want to watch?"}
              </span>
              <IconFindMini />
            </button>
          ) : (
            <div className="solo-top-search-spacer" aria-hidden />
          )}
          {desktop ? (
            <div className="solo-top-actions">
              <div className="solo-top-party" data-oxide="party">
                <button
                  type="button"
                  className={`solo-top-chip ${partyMenuOpen ? "is-open" : ""}`}
                  aria-expanded={partyMenuOpen}
                  aria-haspopup="menu"
                  onClick={() => setPartyMenuOpen((v) => !v)}
                >
                  <IconParty />
                  <span>Watch party</span>
                  <span className="solo-top-chip-caret" aria-hidden>
                    ▾
                  </span>
                </button>
                {partyMenuOpen && (
                  <div
                    className="solo-top-party-menu"
                    role="menu"
                    aria-label="Watch party"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      className="solo-top-party-option"
                      onClick={() => {
                        setPartyMenuOpen(false);
                        setPartyMode("start");
                        setPartyOpen(true);
                      }}
                    >
                      <span className="solo-top-party-option-kicker">Host</span>
                      Start party
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="solo-top-party-option"
                      onClick={() => {
                        setPartyMenuOpen(false);
                        setPartyMode("join");
                        setPartyOpen(true);
                      }}
                    >
                      <span className="solo-top-party-option-kicker">Guest</span>
                      Join party
                    </button>
                  </div>
                )}
              </div>
              <button
                type="button"
                className={`solo-top-chip solo-top-proxy ${
                  proxy?.running ? "is-online" : "is-offline"
                }`}
                data-oxide="proxy"
                title={
                  proxy?.running
                    ? `TV proxy online${proxy.origin ? ` · ${proxy.origin}` : ""}`
                    : "TV proxy offline — click to start"
                }
                aria-label={
                  proxy?.running ? "TV proxy online" : "TV proxy offline"
                }
                disabled={proxyBusy}
                onClick={() => {
                  setPartyMenuOpen(false);
                  if (proxy?.running) {
                    openDesktopSettings("proxy");
                    return;
                  }
                  setProxyBusy(true);
                  void startTvProxy()
                    .then(setProxy)
                    .catch(() => openDesktopSettings("proxy"))
                    .finally(() => setProxyBusy(false));
                }}
              >
                <span
                  className="solo-top-proxy-dot"
                  aria-hidden
                />
                <span>
                  {proxyBusy
                    ? "Starting…"
                    : proxy?.running
                      ? "Proxy online"
                      : "Proxy offline"}
                </span>
              </button>
              {profile ? (
                <button
                  type="button"
                  className="solo-top-icon-btn solo-top-profile"
                  data-oxide="profile"
                  title={`Switch profile (${profile.name})`}
                  aria-label={`Switch profile, ${profile.name}`}
                  onClick={() => {
                    setPartyMenuOpen(false);
                    setProfileSwitchOpen(true);
                  }}
                >
                  <ProfileAvatar
                    className="solo-top-profile-avatar"
                    src={profile.avatarDataUrl}
                    name={profile.name}
                  />
                </button>
              ) : null}
              <button
                type="button"
                className="solo-top-icon-btn solo-top-settings-btn"
                data-oxide="settings"
                title="Settings"
                aria-label="Settings"
                onClick={() => {
                  setPartyMenuOpen(false);
                  setSettingsTab("integrations");
                  setSettingsIntegration(null);
                  setSettingsOpen(true);
                }}
              >
                <IconSettings />
              </button>
            </div>
          ) : partyPickBanner ? null : (
            <>
              <button
                type="button"
                className="solo-top-link solo-top-info"
                data-oxide="info"
                title="Stream info & tests"
                aria-label="Stream info and tests"
                onClick={() => setStreamInfoOpen(true)}
              >
                Info
              </button>
              <span data-oxide="party">
                <AppLink href="/" className="solo-top-link">
                  Watch party
                </AppLink>
              </span>
            </>
          )}
        </header>
      )}

      {!tv && sidebarNav && navOpen && (
        <button
          type="button"
          className="solo-sidebar-scrim"
          aria-label="Close menu"
          onClick={closeNav}
        />
      )}

      {tv && overlayHeader && !navOpen && (
        <p className="solo-tv-nav-hint">Press ↑ for menu</p>
      )}

      {children}

      <SoloBottomNav
        ref={navRef}
        active={searchOpen && !tv ? "find" : active}
        onSelectTab={
          onSelectTab
            ? (tab) => {
                setSearchOpen(false);
                onSelectTab(tab);
              }
            : undefined
        }
        onItemActivate={sidebarNav ? closeNav : undefined}
        onFind={() => {
          if (tv) {
            // Hide dock so the search field is not covered; scroll to top for fixed overlay.
            closeNav();
            scrollTvShellToTop();
          } else if (sidebarNav) {
            closeNav();
          } else {
            openNav();
          }
          setSearchOpen(true);
        }}
        open={navOpen}
        tv={tv}
        onFocusCapture={openNav}
        onBlurCapture={onNavBlur}
        profileLabel={profile?.name ?? null}
        profileAvatarUrl={dockAvatarUrl(profile?.avatarDataUrl)}
        profileLiveAvatarUrl={dockAvatarUrl(profile?.avatarLiveDataUrl)}
        onSwitchProfile={() => {
          if (tv) {
            // Return to Who’s watching gate (overlay is flaky with TV remote).
            signOutProfile();
            return;
          }
          setProfileSwitchOpen(true);
        }}
      />
      {/* Cast chip bottom-right on desktop — not inside the dock/navbar. */}
      {!tv ? <SoloTvCastBar placement="floating" /> : null}
      <SoloSearch
        open={searchOpen}
        placement={tv ? "overlay" : "dock"}
        scope={active === "anime" ? "anime" : "all"}
        onClose={() => {
          setSearchOpen(false);
          if (tv) focusPageStart();
        }}
      />
      {!tv && (
        <SoloStreamInfo
          open={streamInfoOpen}
          onClose={() => setStreamInfoOpen(false)}
        />
      )}
      {desktop && (
        <>
          <SoloDesktopSettings
            open={settingsOpen}
            initialTab={settingsTab}
            initialIntegration={settingsIntegration}
            onClose={() => {
              setSettingsOpen(false);
              setSettingsIntegration(null);
            }}
          />
          <SoloPartyLauncher
            open={partyOpen}
            initialMode={partyMode}
            onClose={() => setPartyOpen(false)}
          />
        </>
      )}
      {profileSwitchOpen && (
        <ProfilePicker
          switching
          onCancelSwitch={() => setProfileSwitchOpen(false)}
        />
      )}
    </div>
  );
}

function IconFindMini() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="m21 21-4.34-4.34" />
      <circle cx="11" cy="11" r="8" />
    </svg>
  );
}
