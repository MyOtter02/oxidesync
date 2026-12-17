import type { NextConfig } from "next";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pluginsDir = path.join(__dirname, "..", "plugins");
const pluginsCatalogDir = path.join(pluginsDir, "catalog");
const pluginsRegistryJson = path.join(pluginsDir, "registry.json");
const pluginsMarketplaceJson = path.join(pluginsDir, "marketplace.json");

// Keep marketplace.json in sync with plugins/catalog/<id>/plugin.json.
spawnSync(process.execPath, [path.join(__dirname, "..", "scripts", "sync-marketplace.mjs")], {
  stdio: "inherit",
});

const BACKEND_URL = process.env.BACKEND_URL || "http://localhost:8080";
const isDesktopBuild = process.env.DESKTOP_BUILD === "1";
const isWebOsBuild = process.env.WEBOS_BUILD === "1";

function withPluginSources(config: NextConfig): NextConfig {
  return {
    ...config,
    // Allow importing reviewed plugin modules from ../plugins
    experimental: {
      ...(config.experimental || {}),
      externalDir: true,
    },
    webpack: (webpackConfig, options) => {
      webpackConfig.resolve = webpackConfig.resolve || {};
      // Prefer frontend/node_modules when compiling ../plugins/catalog/*/module.
      webpackConfig.resolve.modules = [
        path.join(__dirname, "node_modules"),
        ...(webpackConfig.resolve.modules || ["node_modules"]),
      ];
      webpackConfig.resolve.alias = {
        ...(webpackConfig.resolve.alias || {}),
        "@oxidesync-plugins/registry.json": pluginsRegistryJson,
        "@oxidesync-plugins/marketplace.json": pluginsMarketplaceJson,
        "@oxidesync-plugins": pluginsCatalogDir,
      };
      if (typeof config.webpack === "function") {
        return config.webpack(webpackConfig, options);
      }
      return webpackConfig;
    },
    turbopack: {
      ...(config.turbopack || {}),
      resolveAlias: {
        ...((config.turbopack && config.turbopack.resolveAlias) || {}),
        "@oxidesync-plugins/registry.json": pluginsRegistryJson,
        "@oxidesync-plugins/marketplace.json": pluginsMarketplaceJson,
        "@oxidesync-plugins": pluginsCatalogDir,
      },
    },
  };
}

const staticExportConfig = (env: Record<string, string>): NextConfig =>
  withPluginSources({
    output: "export",
    trailingSlash: true,
    images: { unoptimized: true },
    env,
  });

const nextConfig: NextConfig = isWebOsBuild
  ? staticExportConfig({
      NEXT_PUBLIC_WEBOS: "1",
      NEXT_PUBLIC_TMDB_CLIENT: "1",
      NEXT_PUBLIC_APP_NAME: "OxideSolo",
      NEXT_PUBLIC_API_URL: "",
      NEXT_PUBLIC_WS_URL: "",
      NEXT_PUBLIC_TMDB_API_KEY: process.env.NEXT_PUBLIC_TMDB_API_KEY || "",
    })
  : isDesktopBuild
    ? staticExportConfig({
        NEXT_PUBLIC_DESKTOP: "1",
        NEXT_PUBLIC_APP_NAME: "Oxidesync",
        NEXT_PUBLIC_API_URL: "",
        NEXT_PUBLIC_WS_URL: "",
        // Solo catalog can use backend /api/catalog; client TMDB is a fallback.
        NEXT_PUBLIC_TMDB_CLIENT: process.env.NEXT_PUBLIC_TMDB_API_KEY
          ? "1"
          : "",
        NEXT_PUBLIC_TMDB_API_KEY: process.env.NEXT_PUBLIC_TMDB_API_KEY || "",
      })
    : withPluginSources({
        output: "standalone",

        // LG TV / phones load via LAN IP; without this Next blocks /_next/* and the UI stays on "Loading…".
        allowedDevOrigins: [
          "192.168.1.99",
          "192.168.0.0/16",
          "10.0.0.0/8",
          "localhost",
          "127.0.0.1",
          "*.local",
          "*.devtunnels.ms",
          "*.euw.devtunnels.ms",
          "*.use.devtunnels.ms",
          "*.trycloudflare.com",
          "*.ngrok-free.app",
          "*.ngrok-free.dev",
          "*.ngrok.io",
        ],

        middlewareClientMaxBodySize: "50gb",

        async rewrites() {
          return [
            {
              source: "/api/:path*",
              destination: `${BACKEND_URL}/api/:path*`,
            },
            {
              source: "/ws/:path*",
              destination: `${BACKEND_URL}/ws/:path*`,
            },
            {
              source: "/watch/:roomId",
              destination: "/watch",
            },
            {
              source: "/solo/watch/:media/:id",
              destination: "/solo/watch",
            },
          ];
        },
      });

export default nextConfig;
