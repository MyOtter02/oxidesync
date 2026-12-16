import type { NextConfig } from "next";

/** Next.js config for Tauri desktop builds (static export served by Rust backend). */
const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
  env: {
    NEXT_PUBLIC_DESKTOP: "1",
    NEXT_PUBLIC_APP_NAME: "Oxidesync",
    NEXT_PUBLIC_API_URL: "",
    NEXT_PUBLIC_WS_URL: "",
    NEXT_PUBLIC_TMDB_CLIENT: process.env.NEXT_PUBLIC_TMDB_API_KEY ? "1" : "",
    NEXT_PUBLIC_TMDB_API_KEY: process.env.NEXT_PUBLIC_TMDB_API_KEY || "",
  },
};

export default nextConfig;
