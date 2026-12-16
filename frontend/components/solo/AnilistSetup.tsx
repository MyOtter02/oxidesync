"use client";

import { useEffect, useState } from "react";

import { openExternal } from "@/lib/openExternal";
import {
  getAniListMeta,
  getAniListUsername,
  setAniListUsername,
  syncAniListWatched,
} from "@/lib/anilistSync";
import { normalizeServerMessage } from "@/lib/normalizeServerMessage";

const ANILIST_HOME = "https://anilist.co";
const ANILIST_SEARCH = "https://anilist.co/search/anime";
const ANILIST_SETTINGS = "https://anilist.co/settings/account";

function profileUrl(username: string) {
  const clean = username.trim().replace(/^@/, "");
  return clean ? `${ANILIST_HOME}/user/${clean}/` : ANILIST_HOME;
}

export function AnilistSetup() {
  const [username, setUsername] = useState("");
  const [savedUser, setSavedUser] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [lastSync, setLastSync] = useState<number | null>(null);
  const [messageError, setMessageError] = useState(false);

  useEffect(() => {
    const saved = getAniListUsername();
    setUsername(saved);
    setSavedUser(saved);
    setLastSync(getAniListMeta().lastSyncAt);
  }, []);

  const openLink = (
    e: React.MouseEvent<HTMLButtonElement>,
    url: string
  ) => {
    e.preventDefault();
    void openExternal(url);
  };

  const ready = savedUser.trim().length > 0;
  const dirty =
    username.trim().replace(/^@/, "").toLowerCase() !== savedUser.trim();

  const saveUsername = () => {
    const clean = username.trim().replace(/^@/, "").toLowerCase();
    setAniListUsername(clean);
    setUsername(clean);
    setSavedUser(clean);
    setMessageError(false);
    setMessage(
      clean
        ? "Username saved. Run sync when you are ready."
        : "Username cleared."
    );
  };

  const clearUsername = () => {
    setAniListUsername("");
    setUsername("");
    setSavedUser("");
    setMessageError(false);
    setMessage("AniList username removed from this profile.");
  };

  const runSync = async () => {
    const clean = username.trim().replace(/^@/, "").toLowerCase();
    if (!clean) {
      setMessageError(true);
      setMessage("Enter your AniList username first.");
      return;
    }
    setBusy(true);
    setMessage(null);
    setMessageError(false);
    try {
      setAniListUsername(clean);
      setSavedUser(clean);
      setUsername(clean);
      const result = await syncAniListWatched(clean);
      const meta = getAniListMeta();
      setLastSync(meta.lastSyncAt);
      setMessage(
        `Synced ${result.fetched} completed titles · ${result.imported} new watched · ${result.reviewsImported} scores · ${result.skipped} already watched` +
          (result.failed ? ` · ${result.failed} unresolved` : "")
      );
    } catch (e) {
      setMessageError(true);
      setMessage(
        e instanceof Error
          ? normalizeServerMessage(e.message)
          : "AniList sync failed"
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="solo-sharing-setup">
      <div
        className={`solo-sharing-status ${ready ? "is-ready" : "is-missing"}`}
      >
        <span className="solo-sharing-status-dot" aria-hidden />
        <div>
          <p className="solo-sharing-status-title">
            {ready ? `Linked as @${savedUser}` : "Not linked yet"}
          </p>
          <p className="solo-sharing-status-copy">
            {ready
              ? "Your public AniList completed list can sync into Watched for anime recommendations. Read-only: Oxidesync never writes back to AniList."
              : "Link your public AniList username to pull completed anime into Watched and power Because you watched on the Anime tab."}
          </p>
          {ready && lastSync != null && (
            <p className="solo-settings-lb-meta" style={{ marginTop: "0.45rem" }}>
              Last sync{" "}
              {new Date(lastSync).toLocaleString(undefined, {
                dateStyle: "medium",
                timeStyle: "short",
              })}
            </p>
          )}
        </div>
      </div>

      <div className="solo-settings-block">
        <div className="solo-settings-block-head">
          <label htmlFor="anilist-user" className="solo-settings-join-label">
            AniList username
          </label>
          <button
            type="button"
            onClick={(e) => openLink(e, ANILIST_SETTINGS)}
            className="solo-settings-text-link"
          >
            Open settings →
          </button>
        </div>

        <div className="solo-settings-input-wrap">
          <input
            id="anilist-user"
            type="text"
            className="solo-settings-input"
            value={username}
            placeholder="yourname"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            onChange={(e) => {
              setUsername(e.target.value);
              setMessage(null);
            }}
          />
        </div>

        <div className="solo-settings-lb-actions solo-sharing-actions">
          <button
            type="button"
            className="solo-btn-secondary"
            disabled={!dirty}
            onClick={saveUsername}
          >
            Save username
          </button>
          <button
            type="button"
            className="solo-btn-primary"
            disabled={busy || !username.trim()}
            onClick={() => void runSync()}
          >
            {busy ? "Syncing…" : "Sync now"}
          </button>
          <button
            type="button"
            className="solo-btn-secondary"
            disabled={!savedUser && !username.trim()}
            onClick={clearUsername}
          >
            Unlink
          </button>
        </div>

        {message && (
          <p
            className={`solo-sharing-message ${
              messageError ? "is-error" : ""
            }`}
          >
            {message}
          </p>
        )}
      </div>

      <div className="solo-sharing-help">
        <h3 className="solo-sharing-help-title">What you get</h3>
        <ul className="solo-lb-features">
          <li>
            <strong>Completed anime</strong> from your public list sync into
            Watched
          </li>
          <li>
            <strong>Scores</strong> become Reviews when present (for Because you
            watched quality)
          </li>
          <li>
            <strong>Anime curated</strong> uses those watches for Because you
            watched rows
          </li>
          <li>
            Catalog browse, Top 10, and search still work without linking an
            account
          </li>
        </ul>
      </div>

      <div className="solo-sharing-help">
        <h3 className="solo-sharing-help-title">How it works</h3>
        <ol className="solo-sharing-help-list">
          <li>
            Make sure your AniList anime list is{" "}
            <strong>public</strong> (same idea as Letterboxd).
          </li>
          <li>
            Enter your username (not a password) and tap{" "}
            <strong>Sync now</strong>.
          </li>
          <li>
            Titles are matched to <strong>TMDB</strong> for playback, then
            stored in this profile’s Watched list.
          </li>
          <li>
            Adult titles stay filtered out of AniList catalog requests (
            <span className="solo-code">isAdult: false</span>).
          </li>
        </ol>

        <div className="solo-lb-quick-links">
          <button
            type="button"
            className="solo-settings-text-link"
            onClick={(e) =>
              openLink(e, ready ? profileUrl(savedUser) : ANILIST_HOME)
            }
          >
            {ready ? `Open @${savedUser} →` : "AniList home →"}
          </button>
          <button
            type="button"
            className="solo-settings-text-link"
            onClick={(e) => openLink(e, ANILIST_SEARCH)}
          >
            Browse anime →
          </button>
        </div>

        <p className="solo-settings-lb-note">
          Read-only public GraphQL. Oxidesync never posts to your AniList
          account and never asks for your password.
        </p>
      </div>
    </div>
  );
}
