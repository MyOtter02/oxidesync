import type { Metadata } from "next";
import { IBM_Plex_Mono, Orbitron, Rajdhani } from "next/font/google";

import { AppShell } from "@/components/AppShell";
import { ThemeBoot } from "@/components/ThemeBoot";
import { THEME_BOOT_SCRIPT } from "@/lib/theme";
import "./globals.css";

const orbitron = Orbitron({
  subsets: ["latin"],
  variable: "--font-orbitron",
  weight: ["400", "500", "600", "700", "800", "900"],
});

const rajdhani = Rajdhani({
  subsets: ["latin"],
  variable: "--font-rajdhani",
  weight: ["400", "500", "600", "700"],
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  variable: "--font-ibm-plex-mono",
  weight: ["400", "500", "600"],
});

const title = process.env.NEXT_PUBLIC_APP_NAME ?? "Watch Party";

const description =
  title === "Oxidesync"
    ? "Sync movies, shows, and videos with friends in real time. Create watch parties that just work."
    : "Watch together in sync — share a link and stream with friends";

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;

export const metadata: Metadata = {
  metadataBase: siteUrl ? new URL(siteUrl) : undefined,
  title,
  description,
  icons: {
    icon: "/oxidelogo.png",
    apple: "/oxidelogo.png",
  },
  openGraph: {
    title,
    description,
    type: "website",
    images: [
      {
        url: "/twitterBanner.jpg",
        alt: "Oxide Sync — Watch Together, Anywhere",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title,
    description,
    images: ["/twitterBanner.jpg"],
  },
};

const ngrokSkipScript = `(function(){try{var h=location.hostname;if(h.indexOf("ngrok")===-1)return;var u=new URL(location.href);if(u.searchParams.get("ngrok-skip-browser-warning"))return;u.searchParams.set("ngrok-skip-browser-warning","1");location.replace(u.toString());}catch(e){}})();`;

/** Runs before paint so LG TV never flashes the desktop solo header. */
const tvBootScript = `(function(){try{var ua=/Web0S|webOS|WebOS|SmartTV|Smart-TV|LG Browser|NetCast/i.test(navigator.userAgent);var q=/(?:^|[?&])tv=1(?:&|$)/.test(location.search);var framed=false;try{framed=window.self!==window.top;}catch(e){framed=true;}if(!(ua||q||framed))return;document.documentElement.classList.add("webos-tv");window.__OXIDE_TV__=1;try{sessionStorage.setItem("oxide_tv","1");}catch(e){}if(!q){var u=new URL(location.href);u.searchParams.set("tv","1");history.replaceState(null,"",u.pathname+u.search+u.hash);}}catch(e){}})();`;

/** Desktop builds must never enter TV remote mode (clears stale session flags). */
const desktopBootScript = `(function(){try{document.documentElement.classList.remove("webos-tv");document.documentElement.classList.add("oxide-desktop");delete window.__OXIDE_TV__;sessionStorage.removeItem("oxide_tv");}catch(e){}})();`;

const isDesktopPublic = process.env.NEXT_PUBLIC_DESKTOP === "1";
const isWebOsPublic = process.env.NEXT_PUBLIC_WEBOS === "1";

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${orbitron.variable} ${rajdhani.variable} ${ibmPlexMono.variable}${
        isWebOsPublic && !isDesktopPublic ? " webos-tv" : ""
      }`}
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: isDesktopPublic ? desktopBootScript : tvBootScript,
          }}
        />
        <script dangerouslySetInnerHTML={{ __html: ngrokSkipScript }} />
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
      </head>
      <body>
        <ThemeBoot />
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
