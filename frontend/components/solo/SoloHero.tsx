"use client";

import {
  useCallback,
  useEffect,
  useState,
  type FocusEvent,
  type MouseEvent,
} from "react";

import type { CatalogItem } from "@/lib/catalog";
import { fetchTitleLogo, soloTitlePath, soloWatchPath } from "@/lib/catalog";
import { isDesktopApp } from "@/lib/desktop";
import { addTitleToPartyQueue } from "@/lib/addTitleToPartyQueue";
import { usePlaySurface, useTvProxySurface } from "@/hooks/useStreamPlugin";
import { getActivePluginPreferredServer } from "@/lib/plugins";
import { navigateToSoloWatch } from "@/lib/navigate";
import {
  getPartyPickSession,
  subscribePartyPickSession,
  type PartyPickSession,
} from "@/lib/partyRoomSession";
import {
  getContinueWatching,
  subscribeContinueWatching,
  upsertContinueWatching,
  type ContinueWatchingEntry,
} from "@/lib/soloContinueWatching";
import { useTvPlayRequest } from "@/hooks/useTvPlayRequest";
import { isPlayOnTvError } from "@/lib/tvPlay";
import { rememberTvTitleExit } from "@/lib/tvReturn";
import { openTitlePayload, stashTitleSeed } from "@/lib/titleOpen";
import {
  isWebOsBuild,
  isWebOsPackaged,
  withTvParam,
  webOsNavigate,
} from "@/lib/webos";
import { IconInfo, IconTv } from "./SoloIcons";
import { SoloTvReadyPrompt } from "./SoloTvReadyPrompt";

const SLIDE_MS = 6500;

interface SoloHeroProps {
  items: CatalogItem[];
}

export function SoloHero({ items }: SoloHeroProps) {
  const tv = isWebOsBuild();
  const desktop =
    !tv && (isDesktopApp() || process.env.NEXT_PUBLIC_DESKTOP === "1");
  const slides = items
    .filter((item) => item.backdrop_url || item.poster_url)
    .slice(0, 10);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [tvBusy, setTvBusy] = useState(false);
  const [tvError, setTvError] = useState<Error | null>(null);
  const [queueBusy, setQueueBusy] = useState(false);
  const [party, setParty] = useState<PartyPickSession | null>(null);
  const [resume, setResume] = useState<ContinueWatchingEntry | null>(null);
  const [logos, setLogos] = useState<Record<string, string | null>>({});
  const canPlay = usePlaySurface();
  const canCast = useTvProxySurface();
  const { requestPlay, picker: tvTargetPicker } = useTvPlayRequest();

  const count = slides.length;
  const item = slides[index] ?? null;
  const inParty = !!party;
  const itemKey = item ? `${item.media_type}-${item.id}` : null;
  const logoUrl =
    (itemKey && logos[itemKey]) ||
    item?.logo_url ||
    null;

  useEffect(() => {
    const sync = () => setParty(getPartyPickSession());
    sync();
    return subscribePartyPickSession(sync);
  }, []);

  const goTo = useCallback(
    (next: number) => {
      if (!count) return;
      setIndex(((next % count) + count) % count);
    },
    [count]
  );

  const slideKey = slides.map((s) => `${s.media_type}-${s.id}`).join("|");

  useEffect(() => {
    setIndex(0);
  }, [slideKey]);

  useEffect(() => {
    let cancelled = false;
    const seed: Record<string, string | null> = {};
    for (const slide of slides) {
      const key = `${slide.media_type}-${slide.id}`;
      if (slide.logo_url) seed[key] = slide.logo_url;
    }
    if (Object.keys(seed).length) {
      setLogos((prev) => ({ ...prev, ...seed }));
    }

    void Promise.all(
      slides.map(async (slide) => {
        const key = `${slide.media_type}-${slide.id}`;
        if (slide.logo_url) return;
        const url = await fetchTitleLogo(slide.media_type, slide.id).catch(
          () => null
        );
        if (cancelled || !url) return;
        setLogos((prev) => (prev[key] ? prev : { ...prev, [key]: url }));
      })
    );

    return () => {
      cancelled = true;
    };
    // slides identity is captured via slideKey
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slideKey]);

  useEffect(() => {
    if (paused || count < 2) return;
    const id = window.setInterval(() => {
      setIndex((prev) => (prev + 1) % count);
    }, SLIDE_MS);
    return () => window.clearInterval(id);
  }, [paused, count, index]);

  useEffect(() => {
    if (!item) {
      setResume(null);
      return;
    }
    const sync = () =>
      setResume(getContinueWatching(item.media_type, item.id));
    sync();
    return subscribeContinueWatching(sync);
  }, [item]);

  if (!item) return null;

  const season = resume?.season ?? 1;
  const episode = resume?.episode ?? 1;
  const resumeAt =
    resume && resume.currentTime > 5 ? resume.currentTime : 0;
  const canContinue = resumeAt > 0;
  const playLabel = inParty
    ? queueBusy
      ? "Adding…"
      : "Add to queue"
    : canContinue
      ? item.media_type === "tv"
        ? `Continue S${season}E${episode}`
        : "Continue Watching"
      : "Play Now";

  const play = () => {
    if (!canPlay) return;
    if (party) {
      if (queueBusy) return;
      setQueueBusy(true);
      void addTitleToPartyQueue({
        media: item.media_type,
        id: item.id,
        title: item.title,
        season,
        episode,
        session: party,
      })
        .catch(() => undefined)
        .finally(() => setQueueBusy(false));
      return;
    }
    // Appear in Continue Watching as soon as Play is pressed.
    upsertContinueWatching({
      item,
      season,
      episode,
      currentTime: resumeAt,
      duration: resume?.duration ?? 0,
      force: true,
      preservePosition: true,
    });
    navigateToSoloWatch(
      item.media_type,
      item.id,
      season,
      episode,
      resumeAt > 0 ? resumeAt : undefined
    );
  };
  const moreInfo = () => {
    const path = soloTitlePath(item.media_type, item.id);
    if (tv) {
      rememberTvTitleExit(item.media_type, item.id);
      stashTitleSeed(item);
      if (isWebOsPackaged()) webOsNavigate(path);
      else window.location.assign(withTvParam(path));
      return;
    }
    openTitlePayload({
      media_type: item.media_type,
      id: item.id,
      seed: item,
    });
  };

  const markHeroActionSelected = (
    target: HTMLElement,
    selected: boolean
  ) => {
    const root = target.parentElement;
    root
      ?.querySelectorAll(".is-selected")
      .forEach((node) => node.classList.remove("is-selected"));
    if (selected) target.classList.add("is-selected");
  };

  const heroActionSelectProps = {
    onMouseEnter: (e: MouseEvent<HTMLElement>) =>
      markHeroActionSelected(e.currentTarget, true),
    onFocus: (e: FocusEvent<HTMLElement>) =>
      markHeroActionSelected(e.currentTarget, true),
    onBlur: (e: FocusEvent<HTMLElement>) =>
      e.currentTarget.classList.remove("is-selected"),
  };
  const sendToTv = () => {
    if (!canCast) return;
    setTvBusy(true);
    setTvError(null);
    upsertContinueWatching({
      item,
      season,
      episode,
      currentTime: resumeAt,
      duration: resume?.duration ?? 0,
      force: true,
      preservePosition: true,
    });
    const contentKind =
      typeof window !== "undefined" &&
      (/\/solo\/anime/.test(window.location.pathname) ||
        new URLSearchParams(window.location.search).get("content") === "anime")
        ? ("anime" as const)
        : (item as { contentKind?: "anime" | "general" }).contentKind;
    void requestPlay(item.media_type, item.id, season, episode, undefined, {
      title: item.title,
      poster_url: item.poster_url,
      contentKind,
      genres: item.genres,
      originalLanguage: item.original_language,
      server: getActivePluginPreferredServer(),
    })
      .catch((e) => {
        if (isPlayOnTvError(e) && e.message === "Cancelled") return;
        if (isPlayOnTvError(e) || e instanceof Error) setTvError(e);
        else setTvError(new Error("Could not play on TV"));
      })
      .finally(() => setTvBusy(false));
  };
  const watchPath = soloWatchPath(
    item.media_type,
    item.id,
    season,
    episode,
    resumeAt > 0 ? resumeAt : undefined
  );

  return (
    <section
      className="solo-hero"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setPaused(false);
        }
      }}
      aria-roledescription="carousel"
      aria-label="Featured titles"
    >
      {slides.map((slide, i) => {
        const src = slide.backdrop_url || slide.poster_url;
        if (!src) return null;
        return (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={`${slide.media_type}-${slide.id}`}
            src={src}
            alt=""
            className={`solo-hero-bg ${i === index ? "is-active" : ""}`}
            aria-hidden={i !== index}
          />
        );
      })}
      <div className="solo-hero-fade" />
      {count > 1 && !tv && (
        <>
          <button
            type="button"
            className="solo-hero-nav solo-hero-nav-prev"
            aria-label="Previous slide"
            tabIndex={-1}
            onClick={() => goTo(index - 1)}
          />
          <button
            type="button"
            className="solo-hero-nav solo-hero-nav-next"
            aria-label="Next slide"
            tabIndex={-1}
            onClick={() => goTo(index + 1)}
          />
        </>
      )}
      <div className="solo-hero-content" aria-live="polite">
        <p className="solo-hero-kicker">
          <span className="solo-hero-tag">
            {item.media_type === "tv" ? "TV Show" : "Movie"}
          </span>
          {item.year != null && (
            <>
              <span className="solo-hero-tag-sep" aria-hidden>
                ·
              </span>
              <span className="solo-hero-tag">{item.year}</span>
            </>
          )}
          {item.rating > 0 && (
            <>
              <span className="solo-hero-tag-sep" aria-hidden>
                ·
              </span>
              <span className="solo-hero-tag">★ {item.rating.toFixed(1)}</span>
            </>
          )}
        </p>
        {logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={logoUrl}
            alt={item.title}
            className="solo-hero-logo"
          />
        ) : (
          <h1 className="solo-hero-title">{item.title}</h1>
        )}
        {item.overview && (
          <p className="solo-hero-overview">{item.overview}</p>
        )}
        <div
          className="solo-hero-actions"
          data-tv-zone="hero"
          onMouseLeave={(e) => {
            e.currentTarget
              .querySelectorAll(".is-selected")
              .forEach((node) => node.classList.remove("is-selected"));
          }}
        >
          {canPlay && (
            <a
              id="solo-hero-play"
              href={watchPath}
              className="solo-btn-primary"
              data-oxide="play"
              data-tv-card="1"
              tabIndex={0}
              {...heroActionSelectProps}
              onClick={(e) => {
                e.preventDefault();
                play();
              }}
            >
              {playLabel}
            </a>
          )}
          {desktop && !inParty && canCast && (
            <button
              type="button"
              className="solo-btn-secondary solo-btn-icon"
              data-oxide="play-tv"
              data-tv-card="1"
              tabIndex={0}
              disabled={tvBusy}
              title={
                tvBusy
                  ? "Sending…"
                  : canContinue
                    ? "Continue on TV"
                    : "Play on TV"
              }
              aria-label={
                tvBusy
                  ? "Sending to TV"
                  : canContinue
                    ? "Continue on TV"
                    : "Play on TV"
              }
              {...heroActionSelectProps}
              onClick={sendToTv}
            >
              <IconTv />
            </button>
          )}
          <button
            id="solo-hero-more"
            type="button"
            className="solo-btn-secondary solo-hero-more"
            data-oxide="more-info"
            data-tv-card="1"
            data-open-title="1"
            data-media-type={item.media_type}
            data-media-id={item.id}
            tabIndex={0}
            title="More info"
            aria-label="More info"
            {...heroActionSelectProps}
            onClick={moreInfo}
          >
            <IconInfo />
            <span>More info</span>
          </button>
        </div>
        {tvError && (
          <SoloTvReadyPrompt
            className="solo-hero-tv-prompt"
            error={tvError}
            onProxyStarted={() => setTvError(null)}
          />
        )}
      </div>

      {count > 1 && (
        <div className="solo-hero-dots" role="tablist" aria-label="Hero slides">
          {slides.map((slide, i) => (
            <button
              key={`${slide.media_type}-${slide.id}-dot`}
              type="button"
              role="tab"
              aria-selected={i === index}
              aria-label={`Go to slide ${i + 1}`}
              className={`solo-hero-dot ${i === index ? "is-active" : ""}`}
              tabIndex={tv ? -1 : 0}
              data-tv-skip={tv ? "1" : undefined}
              onClick={() => goTo(i)}
            />
          ))}
        </div>
      )}
      {tvTargetPicker}
    </section>
  );
}
