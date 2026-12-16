/**
 * Settings → Integrations marketplace catalog.
 */

export type IntegrationId = "ngrok" | "letterboxd" | "anilist";

export type IntegrationManifest = {
  id: IntegrationId;
  name: string;
  tagline: string;
  description: string;
  /** Short chips shown on the card. */
  caps: string[];
  /** Brand accent for the card banner / icon. */
  accent: string;
  accentSoft: string;
  homepage: string;
  /** Per-profile vs device-wide. */
  scope: "profile" | "device";
};

export const INTEGRATIONS: IntegrationManifest[] = [
  {
    id: "ngrok",
    name: "ngrok",
    tagline: "Share party tunnels",
    description:
      "Add your ngrok authtoken so Share party can open a temporary public tunnel with the bundled ngrok binary.",
    caps: ["Share party", "Public tunnel", "Authtoken"],
    accent: "#1f1e37",
    accentSoft: "#9b8cff",
    homepage: "https://ngrok.com",
    scope: "device",
  },
  {
    id: "letterboxd",
    name: "Letterboxd",
    tagline: "Film diary & reviews",
    description:
      "Link your public Letterboxd profile and sync watched titles, star ratings, and written reviews into Bookmarks.",
    caps: ["Watched sync", "Ratings", "Reviews"],
    accent: "#00e054",
    accentSoft: "#1ce783",
    homepage: "https://letterboxd.com",
    scope: "profile",
  },
  {
    id: "anilist",
    name: "AniList",
    tagline: "Anime rankings & watched sync",
    description:
      "Powers anime browse, Top 10, and search. Link your public AniList username to sync completed titles into Watched for recommendations.",
    caps: ["Anime browse", "Watched sync", "Top 10"],
    accent: "#02a9ff",
    accentSoft: "#3db8ff",
    homepage: "https://anilist.co",
    scope: "profile",
  },
];

export function getIntegrationById(
  id: IntegrationId
): IntegrationManifest | undefined {
  return INTEGRATIONS.find((i) => i.id === id);
}

export function isIntegrationId(value: unknown): value is IntegrationId {
  return (
    value === "ngrok" || value === "letterboxd" || value === "anilist"
  );
}
