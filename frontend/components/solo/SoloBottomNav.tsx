"use client";

import { forwardRef, type FocusEventHandler, type ReactNode } from "react";

import { AppLink } from "@/components/AppLink";
import { AppLogo } from "@/components/AppLogo";
import { ProfileAvatar } from "@/components/profiles/ProfileAvatar";

import {
  IconAnime,
  IconBookmarks,
  IconFind,
  IconHome,
  IconMovies,
  IconSettings,
  IconTv,
} from "./SoloIcons";

export type SoloTab =
  | "home"
  | "movies"
  | "anime"
  | "tv"
  | "find"
  | "bookmarks"
  | "discover"; // legacy alias → treat like movies in active state

interface SoloBottomNavProps {
  active: SoloTab;
  onFind?: () => void;
  /** When set, dock stays on the current page and switches tabs in-place. */
  onSelectTab?: (tab: SoloTab) => void;
  /** Fires when any nav item is activated (link or button). */
  onItemActivate?: () => void;
  open?: boolean;
  tv?: boolean;
  onFocusCapture?: FocusEventHandler<HTMLElement>;
  onBlurCapture?: FocusEventHandler<HTMLElement>;
  onSwitchProfile?: () => void;
  profileLabel?: string | null;
  profileAvatarUrl?: string | null;
  profileLiveAvatarUrl?: string | null;
  /** Trailing dock slot (e.g. Streaming on TV chip). */
  endSlot?: ReactNode;
}

function DockItem({
  tab,
  title,
  active,
  open,
  tv,
  onSelectTab,
  onItemActivate,
  href,
  children,
}: {
  tab: SoloTab;
  title: string;
  active: boolean;
  open: boolean;
  tv: boolean;
  onSelectTab?: (tab: SoloTab) => void;
  onItemActivate?: () => void;
  href: string;
  children: ReactNode;
}) {
  const className = `solo-dock-item ${active ? "is-active" : ""}`;
  const shared = {
    className,
    title,
    "data-tv-card": tv ? ("1" as const) : undefined,
    "data-tv-nav": tab === "discover" ? "movies" : tab,
    tabIndex: open ? 0 : -1,
  };

  if (onSelectTab) {
    return (
      <button
        type="button"
        {...shared}
        onClick={() => {
          onSelectTab(tab);
          onItemActivate?.();
        }}
      >
        {children}
      </button>
    );
  }

  return (
    <AppLink
      href={href}
      {...shared}
      onClick={() => onItemActivate?.()}
    >
      {children}
    </AppLink>
  );
}

export const SoloBottomNav = forwardRef<HTMLElement, SoloBottomNavProps>(
  function SoloBottomNav(
    {
      active,
      onFind,
      onSelectTab,
      onItemActivate,
      open = true,
      tv = false,
      onFocusCapture,
      onBlurCapture,
      onSwitchProfile,
      profileLabel,
      profileAvatarUrl,
      profileLiveAvatarUrl,
      endSlot,
    },
    ref
  ) {
    const moviesActive = active === "movies" || active === "discover";

    return (
      <nav
        ref={ref}
        id="solo-main-nav"
        className={`solo-dock ${tv ? "solo-dock-tv" : ""} ${
          open ? "is-open" : "is-closed"
        }`}
        aria-label="Main"
        aria-hidden={!open}
        data-tv-zone={tv ? "nav" : undefined}
        onFocusCapture={onFocusCapture}
        onBlurCapture={onBlurCapture}
      >
        {/* Cluster width = surface only (centered). Cast strip is absolute extra on the right. */}
        <div className="solo-dock-cluster">
          {/* Surface holds glass blur — keep transform on outer .solo-dock only. */}
          <div className="solo-dock-surface">
            <button
              type="button"
              className={`solo-dock-brand${tv ? "" : " solo-dock-brand-desktop"}`}
              title="Oxidesync"
              aria-label="Oxidesync"
              tabIndex={open && !tv ? 0 : -1}
              data-tv-card={undefined}
              onClick={() => {
                /* Brand mark only — profile switch lives on the right on TV. */
              }}
            >
              <AppLogo
                variant="full"
                size={tv ? 36 : 44}
                className={`solo-dock-brand-mark${
                  tv ? " solo-dock-brand-mark-tv" : ""
                }`}
              />
            </button>
            <div className="solo-dock-primary">
              <DockItem
                tab="home"
                title="Home"
                href="/solo/"
                active={active === "home"}
                open={open}
                tv={tv}
                onSelectTab={onSelectTab}
                onItemActivate={onItemActivate}
              >
                <IconHome />
                <span className="solo-dock-label">Home</span>
              </DockItem>
              <DockItem
                tab="movies"
                title="Movies"
                href="/solo/movies/"
                active={moviesActive}
                open={open}
                tv={tv}
                onSelectTab={onSelectTab}
                onItemActivate={onItemActivate}
              >
                <IconMovies />
                <span className="solo-dock-label">Movies</span>
              </DockItem>
              <DockItem
                tab="tv"
                title="TV"
                href="/solo/tv/"
                active={active === "tv"}
                open={open}
                tv={tv}
                onSelectTab={onSelectTab}
                onItemActivate={onItemActivate}
              >
                <IconTv />
                <span className="solo-dock-label">TV</span>
              </DockItem>
              <DockItem
                tab="anime"
                title="Anime"
                href="/solo/anime/"
                active={active === "anime"}
                open={open}
                tv={tv}
                onSelectTab={onSelectTab}
                onItemActivate={onItemActivate}
              >
                <IconAnime />
                <span className="solo-dock-label">Anime</span>
              </DockItem>
              <button
                type="button"
                className={`solo-dock-item ${active === "find" ? "is-active" : ""}`}
                title="Find"
                data-tv-card={tv ? "1" : undefined}
                data-tv-nav="find"
                onClick={onFind}
                tabIndex={open ? 0 : -1}
              >
                <IconFind />
                <span className="solo-dock-label">Find</span>
              </button>
              <DockItem
                tab="bookmarks"
                title="Bookmarks"
                href="/solo/bookmarks/"
                active={active === "bookmarks"}
                open={open}
                tv={tv}
                onSelectTab={onSelectTab}
                onItemActivate={onItemActivate}
              >
                <IconBookmarks />
                <span className="solo-dock-label">Bookmarks</span>
              </DockItem>
            </div>
            {tv ? (
              <>
                <div className="solo-dock-divider solo-dock-divider-tv" aria-hidden />
                <div className="solo-dock-secondary solo-dock-secondary-tv">
                  <button
                    type="button"
                    className="solo-dock-item solo-dock-profile-btn"
                    title={
                      profileLabel
                        ? `Profile: ${profileLabel} — switch user`
                        : "Switch profile"
                    }
                    aria-label={
                      profileLabel
                        ? `Switch profile, ${profileLabel}`
                        : "Switch profile"
                    }
                    data-tv-card="1"
                    data-tv-nav="profile"
                    data-oxide="profile"
                    tabIndex={open ? 0 : -1}
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      onItemActivate?.();
                      onSwitchProfile?.();
                    }}
                  >
                    <span className="solo-dock-profile-avatar" aria-hidden>
                      <ProfileAvatar
                        src={profileAvatarUrl}
                        liveSrc={profileLiveAvatarUrl}
                        name={profileLabel || "User"}
                      />
                    </span>
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="solo-dock-divider" aria-hidden />
                <div className="solo-dock-secondary">
                  <button
                    type="button"
                    className="solo-dock-item"
                    title="Settings"
                    data-oxide="settings"
                    data-tv-nav="settings"
                    tabIndex={open ? 0 : -1}
                    onClick={() => {
                      onItemActivate?.();
                      window.dispatchEvent(new Event("oxide-open-settings"));
                    }}
                  >
                    <IconSettings />
                    <span className="solo-dock-label">Settings</span>
                  </button>
                </div>
              </>
            )}
          </div>
          {!tv && endSlot ? (
            <div className="solo-dock-end">{endSlot}</div>
          ) : null}
        </div>
      </nav>
    );
  }
);
