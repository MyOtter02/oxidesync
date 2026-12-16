import { profileStorageKey } from "@/lib/profiles";
import { upsertReview } from "@/lib/soloReviews";
import { importWatched, isWatched } from "@/lib/soloWatched";

function userKey() {
  return profileStorageKey("anilist_username");
}
function metaKey() {
  return profileStorageKey("anilist_meta");
}

export type AniListSyncResult = {
  fetched: number;
  imported: number;
  skipped: number;
  failed: number;
  reviewsImported: number;
};

type AniListMeta = {
  username: string;
  lastSyncAt: number | null;
  lastImported: number;
};

function readMeta(): AniListMeta {
  if (typeof window === "undefined") {
    return { username: "", lastSyncAt: null, lastImported: 0 };
  }
  try {
    const raw = localStorage.getItem(metaKey());
    if (!raw) {
      return {
        username: getAniListUsername(),
        lastSyncAt: null,
        lastImported: 0,
      };
    }
    const parsed = JSON.parse(raw) as Partial<AniListMeta>;
    return {
      username: String(parsed.username || getAniListUsername()),
      lastSyncAt:
        typeof parsed.lastSyncAt === "number" ? parsed.lastSyncAt : null,
      lastImported:
        typeof parsed.lastImported === "number" ? parsed.lastImported : 0,
    };
  } catch {
    return {
      username: getAniListUsername(),
      lastSyncAt: null,
      lastImported: 0,
    };
  }
}

function writeMeta(meta: AniListMeta) {
  if (typeof window === "undefined") return;
  localStorage.setItem(metaKey(), JSON.stringify(meta));
}

export function getAniListUsername(): string {
  if (typeof window === "undefined") return "";
  return (localStorage.getItem(userKey()) || "").trim();
}

export function setAniListUsername(username: string): void {
  if (typeof window === "undefined") return;
  const clean = username.trim().replace(/^@/, "").toLowerCase();
  if (clean) localStorage.setItem(userKey(), clean);
  else localStorage.removeItem(userKey());
  const meta = readMeta();
  writeMeta({ ...meta, username: clean });
}

export function getAniListMeta(): AniListMeta {
  return readMeta();
}

/** AniList score is 0–100 → approximate 0–5 stars for Reviews. */
function scoreToStars(score: number): number {
  return Math.min(5, Math.max(0.5, Math.round((score / 20) * 2) / 2));
}

/**
 * Pull public AniList COMPLETED list → Watched (+ optional Reviews from scores).
 * Read-only: never writes back to AniList.
 */
export async function syncAniListWatched(
  username = getAniListUsername()
): Promise<AniListSyncResult> {
  const clean = username.trim().replace(/^@/, "").toLowerCase();
  if (!clean) throw new Error("Enter your AniList username");

  setAniListUsername(clean);

  const { clientFetchAniListUserCompleted } = await import(
    "@/lib/anilistClient"
  );
  const entries = await clientFetchAniListUserCompleted(clean, 200);

  let imported = 0;
  let skipped = 0;
  let failed = 0;
  let reviewsImported = 0;

  for (const entry of entries) {
    const item = entry.item;
    if (!item?.id || !item.media_type) {
      failed += 1;
      continue;
    }

    if (entry.score != null && entry.score > 0) {
      const review = upsertReview(item, scoreToStars(entry.score), {
        updatedAt: entry.completedAtMs ?? undefined,
      });
      if (review) reviewsImported += 1;
    }

    if (isWatched(item.media_type, item.id)) {
      skipped += 1;
      continue;
    }

    const marked = importWatched(item, {
      progress: 1,
      updatedAt: entry.completedAtMs ?? Date.now(),
      source: "anilist",
    });
    if (!marked) {
      failed += 1;
      continue;
    }
    imported += 1;
  }

  writeMeta({
    username: clean,
    lastSyncAt: Date.now(),
    lastImported: imported,
  });

  return {
    fetched: entries.length,
    imported,
    skipped,
    failed,
    reviewsImported,
  };
}
