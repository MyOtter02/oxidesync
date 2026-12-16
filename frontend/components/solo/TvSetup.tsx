"use client";

import { useCallback, useEffect, useState } from "react";

import { LgTvSetup } from "@/components/LgTvSetup";
import {
  deleteHomeTv,
  fetchHomeTvs,
  partitionHomeTvs,
  setHomeTvLabel,
  setPreferredTvId,
  type HomeTv,
} from "@/lib/homeTvs";
import { openDesktopSettings } from "@/lib/desktopSettings";
import { openExternal } from "@/lib/openExternal";

type TvBrandId = "lg" | "samsung" | "sony" | "android-tv" | "roku" | "fire-tv";

type TvBrand = {
  id: TvBrandId;
  name: string;
  blurb: string;
  available: boolean;
  learnMoreUrl?: string;
};

const TV_BRANDS: TvBrand[] = [
  {
    id: "lg",
    name: "LG",
    blurb: "webOS · OxideSolo IPK",
    available: true,
    learnMoreUrl: "https://webostv.developer.lge.com/",
  },
  {
    id: "samsung",
    name: "Samsung",
    blurb: "Tizen Smart TV",
    available: false,
    learnMoreUrl: "https://developer.samsung.com/smarttv",
  },
  {
    id: "sony",
    name: "Sony",
    blurb: "Google TV / Android TV",
    available: false,
    learnMoreUrl: "https://developer.sony.com/tv",
  },
  {
    id: "android-tv",
    name: "Android TV",
    blurb: "Google TV devices",
    available: false,
    learnMoreUrl: "https://developer.android.com/tv",
  },
  {
    id: "roku",
    name: "Roku",
    blurb: "Roku OS channel",
    available: false,
    learnMoreUrl: "https://developer.roku.com/",
  },
  {
    id: "fire-tv",
    name: "Fire TV",
    blurb: "Amazon Fire TV Stick / Cube",
    available: false,
    learnMoreUrl: "https://developer.amazon.com/apps-and-games/fire-tv",
  },
];

type View =
  | { kind: "home" }
  | { kind: "add" }
  | {
      kind: "guide";
      brand: TvBrandId;
      /** Rebind this ares device; omit with addNew for a fresh TV. */
      deviceId?: string;
      addNew?: boolean;
    };

function BrandMark({ id }: { id: TvBrandId }) {
  switch (id) {
    case "lg":
      return (
        <svg viewBox="0 0 64 64" className="solo-tv-brand-mark" aria-hidden>
          <circle cx="32" cy="32" r="30" fill="#A50034" />
          <circle cx="32" cy="32" r="22" fill="#fff" />
          <text
            x="32"
            y="38"
            textAnchor="middle"
            fontSize="18"
            fontWeight="800"
            fill="#A50034"
            fontFamily="system-ui, sans-serif"
          >
            LG
          </text>
        </svg>
      );
    case "samsung":
      return (
        <svg viewBox="0 0 64 64" className="solo-tv-brand-mark" aria-hidden>
          <rect width="64" height="64" rx="14" fill="#1428A0" />
          <ellipse
            cx="32"
            cy="32"
            rx="22"
            ry="12"
            fill="none"
            stroke="#fff"
            strokeWidth="3.2"
          />
        </svg>
      );
    case "sony":
      return (
        <svg viewBox="0 0 64 64" className="solo-tv-brand-mark" aria-hidden>
          <rect width="64" height="64" rx="14" fill="#111" />
          <text
            x="32"
            y="38"
            textAnchor="middle"
            fontSize="13"
            fontWeight="700"
            letterSpacing="0.08em"
            fill="#fff"
            fontFamily="system-ui, sans-serif"
          >
            SONY
          </text>
        </svg>
      );
    case "android-tv":
      return (
        <svg viewBox="0 0 64 64" className="solo-tv-brand-mark" aria-hidden>
          <rect width="64" height="64" rx="14" fill="#3DDC84" />
          <path
            d="M20 38c0-7.2 5.4-13 12-13s12 5.8 12 13"
            fill="none"
            stroke="#0b1f12"
            strokeWidth="3"
            strokeLinecap="round"
          />
          <circle cx="26" cy="30" r="2.2" fill="#0b1f12" />
          <circle cx="38" cy="30" r="2.2" fill="#0b1f12" />
          <path
            d="M24 22l-3-5M40 22l3-5"
            stroke="#0b1f12"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </svg>
      );
    case "roku":
      return (
        <svg viewBox="0 0 64 64" className="solo-tv-brand-mark" aria-hidden>
          <rect width="64" height="64" rx="14" fill="#6C3C97" />
          <text
            x="32"
            y="38"
            textAnchor="middle"
            fontSize="14"
            fontWeight="800"
            fill="#fff"
            fontFamily="system-ui, sans-serif"
          >
            Roku
          </text>
        </svg>
      );
    case "fire-tv":
      return (
        <svg viewBox="0 0 64 64" className="solo-tv-brand-mark" aria-hidden>
          <rect width="64" height="64" rx="14" fill="#FC4C02" />
          <path
            d="M22 40c6-10 10-14 18-18-2 8-1 14 4 20-8-2-14 0-22-2z"
            fill="#fff"
          />
        </svg>
      );
  }
}

function TvCardSkeleton() {
  return (
    <li className="solo-home-tv-card solo-home-tv-card-skeleton" aria-hidden>
      <div className="solo-home-tv-card-main">
        <span className="solo-home-tv-skel solo-home-tv-skel-avatar" />
        <div className="solo-home-tv-copy">
          <div className="solo-home-tv-title-row">
            <span className="solo-home-tv-skel solo-home-tv-skel-title" />
            <span className="solo-home-tv-skel solo-home-tv-skel-badge" />
          </div>
          <span className="solo-home-tv-skel solo-home-tv-skel-meta" />
        </div>
      </div>
      <div className="solo-home-tv-actions">
        <span className="solo-home-tv-skel solo-home-tv-skel-btn" />
        <span className="solo-home-tv-skel solo-home-tv-skel-btn" />
      </div>
    </li>
  );
}

function TvCard({
  tv,
  isMyTv,
  onManage,
  onMakeMine,
  onRename,
  onDelete,
  deleting,
}: {
  tv: HomeTv;
  isMyTv?: boolean;
  onManage: () => void;
  onMakeMine?: () => void;
  onRename: (label: string) => void;
  onDelete: () => void;
  deleting?: boolean;
}) {
  const [confirmRemove, setConfirmRemove] = useState(false);

  return (
    <li
      className={`solo-home-tv-card ${
        tv.online ? "is-online" : "is-offline"
      }${isMyTv ? " is-mine" : ""}`}
    >
      <div className="solo-home-tv-card-main">
        <span className="solo-home-tv-avatar" aria-hidden>
          TV
        </span>
        <div className="solo-home-tv-copy">
          <div className="solo-home-tv-title-row">
            <input
              className="solo-home-tv-name-input"
              value={tv.label}
              aria-label="TV name"
              onChange={(e) => onRename(e.target.value)}
            />
            <span
              className={`solo-home-tv-status ${
                tv.online ? "is-on" : "is-off"
              }`}
            >
              {tv.online ? "Active" : "Inactive"}
            </span>
            {isMyTv ? (
              <span className="solo-home-tv-mine-badge">My TV</span>
            ) : null}
          </div>
          <p className="solo-home-tv-meta">
            {tv.brand.toUpperCase()}
            {tv.ip ? ` · ${tv.ip}` : ""}
            {isMyTv ? " · Default for Play on TV" : ""}
          </p>
        </div>
      </div>
      {confirmRemove ? (
        <div className="solo-home-tv-actions solo-home-tv-confirm">
          <p className="solo-home-tv-confirm-copy">
            Remove from this computer? OxideSolo stays installed on the TV.
          </p>
          <button
            type="button"
            className="solo-btn-secondary"
            disabled={deleting}
            onClick={() => setConfirmRemove(false)}
          >
            Cancel
          </button>
          <button
            type="button"
            className="solo-btn-secondary"
            disabled={deleting}
            onClick={() => {
              setConfirmRemove(false);
              onDelete();
            }}
          >
            {deleting ? "Removing…" : "Confirm remove"}
          </button>
        </div>
      ) : (
        <div className="solo-home-tv-actions">
          <button
            type="button"
            className="solo-btn-secondary"
            onClick={onManage}
            disabled={deleting}
          >
            Manage
          </button>
          {!isMyTv && onMakeMine ? (
            <button
              type="button"
              className="solo-btn-secondary"
              onClick={onMakeMine}
              disabled={deleting}
            >
              Set as My TV
            </button>
          ) : null}
          <button
            type="button"
            className="solo-home-tv-action-quiet"
            onClick={() => setConfirmRemove(true)}
            disabled={deleting}
          >
            {deleting ? "Removing…" : "Remove"}
          </button>
        </div>
      )}
    </li>
  );
}

export function TvSetup() {
  const [view, setView] = useState<View>({ kind: "home" });
  const [devices, setDevices] = useState<HomeTv[]>([]);
  const [statusMsg, setStatusMsg] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const listed = await fetchHomeTvs();
      setDevices(listed.devices);
      setStatusMsg(listed.message);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Could not load home TVs"
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    // Pause polling while a remove is in flight so an online/active TV
    // cannot fight the delete with a stale list refresh.
    if (removingId) return;
    const id = window.setInterval(() => void refresh(), 8000);
    return () => window.clearInterval(id);
  }, [refresh, removingId]);

  const onRemoveTv = useCallback(
    async (tv: HomeTv) => {
      setRemovingId(tv.id);
      setError(null);
      try {
        await deleteHomeTv(tv.id);
        setDevices((prev) => prev.filter((d) => d.id !== tv.id));
        setStatusMsg(`Removed ${tv.label}.`);
        // If we were managing this TV, go back to the home list.
        setView((v) =>
          v.kind === "guide" && v.deviceId === tv.id ? { kind: "home" } : v
        );
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not remove TV");
      } finally {
        setRemovingId(null);
        void refresh();
      }
    },
    [refresh]
  );

  const { myTv, otherTvs } = partitionHomeTvs(devices);
  const brand =
    view.kind === "guide"
      ? TV_BRANDS.find((b) => b.id === view.brand) ?? null
      : null;

  if (view.kind === "guide" && view.brand === "lg") {
    const managed = view.deviceId
      ? devices.find((d) => d.id === view.deviceId) ?? null
      : null;
    return (
      <div className="solo-tv-setup">
        <button
          type="button"
          className="solo-tv-setup-back"
          onClick={() => {
            setView({ kind: "home" });
            void refresh();
          }}
        >
          ← Home TVs
        </button>
        <div className="solo-tv-setup-guide-head">
          <BrandMark id="lg" />
          <div>
            <h3 className="solo-tv-setup-guide-title">LG TV</h3>
            <p className="solo-tv-setup-guide-copy">
              Follow the steps below. One screen at a time.
            </p>
            {managed ? (
              <div className="solo-home-tv-actions solo-tv-setup-guide-actions">
                <button
                  type="button"
                  className="solo-home-tv-action-quiet"
                  disabled={removingId === managed.id}
                  onClick={() => void onRemoveTv(managed)}
                >
                  {removingId === managed.id
                    ? "Removing…"
                    : `Remove ${managed.label}`}
                </button>
              </div>
            ) : null}
          </div>
        </div>
        <div className="solo-settings-tv">
          <LgTvSetup
            embedded
            deviceId={view.deviceId}
            addNew={view.addNew}
          />
        </div>
      </div>
    );
  }

  if (view.kind === "guide" && brand && !brand.available) {
    return (
      <div className="solo-tv-setup">
        <button
          type="button"
          className="solo-tv-setup-back"
          onClick={() => setView({ kind: "add" })}
        >
          ← Add TV
        </button>
        <div className="solo-tv-coming">
          <BrandMark id={brand.id} />
          <div>
            <p className="solo-tv-coming-badge">Coming soon</p>
            <h3 className="solo-tv-setup-guide-title">{brand.name}</h3>
            <p className="solo-tv-setup-guide-copy">
              {brand.blurb}. A guided install for this platform is not ready
              yet. LG webOS is available today.
            </p>
            {brand.learnMoreUrl && (
              <button
                type="button"
                className="solo-settings-text-link"
                onClick={() => void openExternal(brand.learnMoreUrl!)}
              >
                Platform docs →
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (view.kind === "add") {
    return (
      <div className="solo-tv-setup">
        <button
          type="button"
          className="solo-tv-setup-back"
          onClick={() => setView({ kind: "home" })}
        >
          ← Home TVs
        </button>
        <p className="solo-settings-lead">
          Choose the platform for the TV you want to add. Titles go to My TV by
          default; pick another under TVs when more are online.
        </p>
        <ul className="solo-tv-brand-grid">
          {TV_BRANDS.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                className={`solo-tv-brand-card ${
                  item.available ? "is-available" : "is-soon"
                }`}
                onClick={() =>
                  setView({
                    kind: "guide",
                    brand: item.id,
                    // First TV → My TV; later adds get a new lg-tv-N slot.
                    ...(myTv
                      ? { addNew: true }
                      : { deviceId: "lg-tv" }),
                  })
                }
              >
                <BrandMark id={item.id} />
                <span className="solo-tv-brand-copy">
                  <span className="solo-tv-brand-name">{item.name}</span>
                  <span className="solo-tv-brand-blurb">{item.blurb}</span>
                </span>
                {item.available ? (
                  <span className="solo-tv-brand-cta">Setup →</span>
                ) : (
                  <span className="solo-tv-brand-soon">Coming soon</span>
                )}
              </button>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <div className="solo-tv-setup">
      <p className="solo-settings-lead">
        Send titles to <strong>My TV</strong> by default. Other paired TVs
        (this home or another) show under <strong>TVs</strong> so you can pick
        the right one. The Mac stream proxy lives under{" "}
        <button
          type="button"
          className="solo-settings-text-link"
          onClick={() => openDesktopSettings("proxy")}
        >
          Proxy
        </button>
        .
      </p>

      {error ? <p className="solo-error">{error}</p> : null}
      {!loading && !error && statusMsg ? (
        <p className="solo-muted solo-home-tv-status-line">{statusMsg}</p>
      ) : null}

      <section className="solo-home-tv-section" aria-labelledby="my-tv-heading">
        <div className="solo-home-tv-section-head">
          <h3 id="my-tv-heading" className="solo-home-tv-section-title">
            My TV
          </h3>
          <button
            type="button"
            className="solo-settings-text-link"
            onClick={() => setView({ kind: "add" })}
            disabled={loading && devices.length === 0}
          >
            Add TV →
          </button>
        </div>
        {loading && devices.length === 0 ? (
          <ul
            className="solo-home-tv-list"
            aria-busy="true"
            aria-label="Loading TVs"
          >
            <TvCardSkeleton />
          </ul>
        ) : myTv ? (
          <ul className="solo-home-tv-list">
            <TvCard
              tv={myTv}
              isMyTv
              onManage={() =>
                setView({
                  kind: "guide",
                  brand: (myTv.brand as TvBrandId) || "lg",
                  deviceId: myTv.id,
                })
              }
              onRename={(label) => {
                setHomeTvLabel(myTv.id, label);
                setDevices((prev) =>
                  prev.map((d) => (d.id === myTv.id ? { ...d, label } : d))
                );
              }}
              onDelete={() => void onRemoveTv(myTv)}
              deleting={removingId === myTv.id}
            />
          </ul>
        ) : (
          <div className="solo-home-tv-empty">
            <p>No TV paired yet.</p>
            <button
              type="button"
              className="solo-btn-secondary"
              onClick={() => setView({ kind: "add" })}
            >
              Add your first TV
            </button>
          </div>
        )}
      </section>

      {loading && devices.length === 0 ? (
        <section
          className="solo-home-tv-section"
          aria-labelledby="tvs-heading-skel"
        >
          <div className="solo-home-tv-section-head">
            <h3 id="tvs-heading-skel" className="solo-home-tv-section-title">
              TVs
            </h3>
          </div>
          <ul
            className="solo-home-tv-list"
            aria-busy="true"
            aria-label="Loading other TVs"
          >
            <TvCardSkeleton />
            <TvCardSkeleton />
          </ul>
        </section>
      ) : otherTvs.length > 0 ? (
        <section className="solo-home-tv-section" aria-labelledby="tvs-heading">
          <div className="solo-home-tv-section-head">
            <h3 id="tvs-heading" className="solo-home-tv-section-title">
              TVs
            </h3>
            <p className="solo-home-tv-section-hint">
              Other paired TVs (this home or another). Set as My TV, or choose
              one when sending a title.
            </p>
          </div>
          <ul className="solo-home-tv-list">
            {otherTvs.map((tv) => (
              <TvCard
                key={tv.id}
                tv={tv}
                onManage={() =>
                  setView({
                    kind: "guide",
                    brand: (tv.brand as TvBrandId) || "lg",
                    deviceId: tv.id,
                  })
                }
                onMakeMine={() => {
                  setPreferredTvId(tv.id);
                  // Force a re-partition around the new preferred TV.
                  setDevices((prev) => prev.map((d) => ({ ...d })));
                }}
                onRename={(label) => {
                  setHomeTvLabel(tv.id, label);
                  setDevices((prev) =>
                    prev.map((d) => (d.id === tv.id ? { ...d, label } : d))
                  );
                }}
                onDelete={() => void onRemoveTv(tv)}
                deleting={removingId === tv.id}
              />
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
