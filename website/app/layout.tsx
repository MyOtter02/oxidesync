import type { Metadata } from "next";
import { IBM_Plex_Mono, Orbitron, Rajdhani } from "next/font/google";
import "./globals.css";

const orbitron = Orbitron({
  subsets: ["latin"],
  variable: "--font-orbitron",
  display: "swap",
});

const rajdhani = Rajdhani({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-rajdhani",
  display: "swap",
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-ibm-plex-mono",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3100",
  ),
  title: "Oxidesync - Self-hosted watch party",
  description:
    "Host locally, share one HTTPS link. Guests join in the browser. Desktop, plugins, and LG webOS TV.",
  openGraph: {
    title: "Oxidesync",
    description: "Self-hosted watch party + solo catalog.",
    images: ["/oxidelogo.png"],
  },
  icons: {
    icon: "/oxidelogo2.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${orbitron.variable} ${rajdhani.variable} ${ibmPlexMono.variable}`}
    >
      <body>{children}</body>
    </html>
  );
}
