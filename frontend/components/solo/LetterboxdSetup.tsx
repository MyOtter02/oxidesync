"use client";

import { useEffect, useState } from "react";

import { openExternal } from "@/lib/openExternal";
import {
  getLetterboxdMeta,
  getLetterboxdUsername,
  setLetterboxdUsername,
  syncLetterboxdWatched,
} from "@/lib/letterboxd";
import { normalizeServerMessage } from "@/lib/normalizeServerMessage";

const LB_HOME = "https://letterboxd.com";
const LB_SIGN_IN = "https://letterboxd.com/sign-in/";
const LB_SETTINGS = "https://letterboxd.com/settings/";

function profileUrl(username: string) {
  const clean = username.trim().replace(/^@/, "").toLowerCase();
  return clean ? `${LB_HOME}/${clean}/` : LB_HOME;
}

function filmsUrl(username: string) {
  const clean = username.trim().replace(/^@/, "").toLowerCase();
  return clean ? `${LB_HOME}/${clean}/films/` : `${LB_HOME}/`;
}

export function LetterboxdSetup() {
  const [username, setUsername] = useState("");
  const [savedUser, setSavedUser] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [lastSync, setLastSync] = useState<number | null>(null);
  const [messageError, setMessageError] = useState(false);

  useEffect(() => {
    const saved = getLetterboxdUsername();
    setUsername(saved);
    setSavedUser(saved);
    setLastSync(getLetterboxdMeta().lastSyncAt);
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
    setLetterboxdUsername(clean);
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
    setLetterboxdUsername("");
    setUsername("");
    setSavedUser("");
    setMessageError(false);
    setMessage("Letterboxd username removed from this device.");
  };

  const runSync = async () => {
    const clean = username.trim().replace(/^@/, "").toLowerCase();
    if (!clean) {
      setMessageError(true);
      setMessage("Enter your Letterboxd username first.");
      return;
    }
    setBusy(true);
    setMessage(null);
    setMessageError(false);
    try {
      setLetterboxdUsername(clean);
      setSavedUser(clean);
      setUsername(clean);
      const result = await syncLetterboxdWatched(clean);
      const meta = getLetterboxdMeta();
      setLastSync(meta.lastSyncAt);
      setMessage(
        `Synced ${result.fetched} titles (${result.fromFilms} films · ${result.fromRatings} ratings · ${result.fromDiary} diary) · ${result.imported} new watched · ${result.reviewsImported} reviews · ${result.skipped} already watched` +
          (result.failed ? ` · ${result.failed} unresolved` : "") +
          (result.truncated
            ? " · some film pages were blocked; sync again later for the rest"
            : "")
      );
    } catch (e) {
      setMessageError(true);
      setMessage(
        e instanceof Error
          ? normalizeServerMessage(e.message)
          : "Letterboxd sync failed"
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
              ? "Your public Letterboxd lists can sync into Bookmarks. Read-only: Oxidesync never writes back to Letterboxd."
              : "Link your public Letterboxd username to pull watched titles, stars, and reviews into Oxidesync."}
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
          <label htmlFor="letterboxd-user" className="solo-settings-join-label">
            Letterboxd username
          </label>
          <button
            type="button"
            onClick={(e) => openLink(e, LB_SETTINGS)}
            className="solo-settings-text-link"
          >
            Open settings →
          </button>
        </div>

        <div className="solo-settings-input-wrap">
          <input
            id="letterboxd-user"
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
            <strong>Watched</strong> from your films list lands in Bookmarks →
            Watched
          </li>
          <li>
            <strong>Star ratings</strong> sync into Bookmarks → Reviews
          </li>
          <li>
            <strong>Diary + written reviews</strong> import when they are public
          </li>
          <li>
            Titles are matched to <strong>TMDB</strong> so they appear in your
            library
          </li>
        </ul>
      </div>

      <div className="solo-sharing-help">
        <h3 className="solo-sharing-help-title">Where to find your username</h3>
        <ol className="solo-sharing-help-list">
          <li>
            Sign in at{" "}
            <button
              type="button"
              onClick={(e) => openLink(e, LB_SIGN_IN)}
              className="solo-settings-text-link"
            >
              letterboxd.com
            </button>
            .
          </li>
          <li>
            Open your profile. The username is the last part of the URL, e.g.{" "}
            <span className="solo-code">letterboxd.com/yourname</span>.
          </li>
          <li>
            You can also confirm it under{" "}
            <button
              type="button"
              onClick={(e) => openLink(e, LB_SETTINGS)}
              className="solo-settings-text-link"
            >
              Account settings
            </button>
            .
          </li>
          <li>
            Paste only the username here (not the full URL), then Save and Sync.
          </li>
        </ol>

        {ready && (
          <div className="solo-lb-quick-links">
            <button
              type="button"
              className="solo-settings-text-link"
              onClick={(e) => openLink(e, profileUrl(savedUser))}
            >
              Your profile →
            </button>
            <button
              type="button"
              className="solo-settings-text-link"
              onClick={(e) => openLink(e, filmsUrl(savedUser))}
            >
              Your films →
            </button>
          </div>
        )}

        <p className="solo-settings-lb-note">
          Only public pages are read. Private lists stay private. Letterboxd may
          rate-limit large accounts; run Sync again if some titles are missing.
        </p>
      </div>
    </div>
  );
}
