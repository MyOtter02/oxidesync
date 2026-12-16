/** Lucide-style icons for the solo bottom nav. */

const svgProps = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true as const,
  className: "solo-dock-icon",
};

export function IconHome() {
  return (
    <svg {...svgProps}>
      <path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8" />
      <path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
    </svg>
  );
}

export function IconDiscover() {
  return (
    <svg {...svgProps}>
      <circle cx="12" cy="12" r="10" />
      <path d="m16.24 7.76-1.804 5.411a2 2 0 0 1-1.265 1.265L7.76 16.24l1.804-5.411a2 2 0 0 1 1.265-1.265z" />
    </svg>
  );
}

export function IconMovies() {
  return (
    <svg {...svgProps}>
      <rect width="18" height="18" x="3" y="3" rx="2" />
      <path d="M7 3v18" />
      <path d="M17 3v18" />
      <path d="M3 7.5h4" />
      <path d="M3 12h18" />
      <path d="M3 16.5h4" />
      <path d="M17 7.5h4" />
      <path d="M17 16.5h4" />
    </svg>
  );
}

export function IconFind() {
  return (
    <svg {...svgProps}>
      <path d="m21 21-4.34-4.34" />
      <circle cx="11" cy="11" r="8" />
    </svg>
  );
}

export function IconMenu() {
  return (
    <svg {...svgProps} className="solo-top-icon">
      <path d="M4 5h16" />
      <path d="M4 12h16" />
      <path d="M4 19h16" />
    </svg>
  );
}

export function IconSettings() {
  return (
    <svg {...svgProps} className="solo-top-icon">
      <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

export function IconParty() {
  return (
    <svg {...svgProps} className="solo-top-icon">
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  );
}

export function IconBookmarks() {
  return (
    <svg {...svgProps}>
      <path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z" />
    </svg>
  );
}

export function IconEye() {
  return (
    <svg {...svgProps}>
      <path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

export function IconBack() {
  return (
    <svg {...svgProps}>
      <path d="m12 19-7-7 7-7" />
      <path d="M19 12H5" />
    </svg>
  );
}

export function IconTv() {
  return (
    <svg {...svgProps}>
      <path d="m17 2-5 5-5-5" />
      <rect width="20" height="15" x="2" y="7" rx="2" />
    </svg>
  );
}

const panelSvgProps = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true as const,
  className: "solo-panel-icon",
};

export function IconProxy() {
  return (
    <svg {...panelSvgProps}>
      <rect width="20" height="8" x="2" y="2" rx="2" ry="2" />
      <rect width="20" height="8" x="2" y="14" rx="2" ry="2" />
      <line x1="6" x2="6.01" y1="6" y2="6" />
      <line x1="6" x2="6.01" y1="18" y2="18" />
    </svg>
  );
}

export function IconBrowser() {
  return (
    <svg {...panelSvgProps}>
      <rect width="20" height="16" x="2" y="4" rx="2" />
      <path d="M2 8h20" />
      <circle cx="6" cy="6" r="0.5" fill="currentColor" stroke="none" />
      <circle cx="8.5" cy="6" r="0.5" fill="currentColor" stroke="none" />
      <circle cx="11" cy="6" r="0.5" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function IconChromium() {
  return (
    <svg {...panelSvgProps}>
      <circle cx="12" cy="12" r="10" />
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2a10 10 0 0 1 8.66 5H12" />
      <path d="M3.34 17A10 10 0 0 1 12 2v10" />
      <path d="M12 22a10 10 0 0 1-8.66-5H12V12" />
    </svg>
  );
}

export function IconDownload() {
  return (
    <svg {...panelSvgProps}>
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="7 10 12 15 17 10" />
      <line x1="12" x2="12" y1="15" y2="3" />
    </svg>
  );
}

export function IconShield() {
  return (
    <svg {...panelSvgProps}>
      <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
    </svg>
  );
}

export function IconCheck() {
  return (
    <svg {...panelSvgProps}>
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

export function IconAlert() {
  return (
    <svg {...panelSvgProps}>
      <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" />
      <path d="M12 9v4" />
      <path d="M12 17h.01" />
    </svg>
  );
}

export function IconRoute() {
  return (
    <svg {...panelSvgProps}>
      <circle cx="6" cy="19" r="3" />
      <path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15" />
      <circle cx="18" cy="5" r="3" />
    </svg>
  );
}

export function IconChevron() {
  return (
    <svg {...panelSvgProps}>
      <path d="m9 18 6-6-6-6" />
    </svg>
  );
}

export function IconInfo() {
  return (
    <svg {...svgProps}>
      <circle cx="12" cy="12" r="10" />
      <path d="M12 16v-4" />
      <path d="M12 8h.01" />
    </svg>
  );
}

export function IconTrailer() {
  return (
    <svg {...svgProps}>
      <circle cx="12" cy="12" r="10" />
      <path d="m10 8 6 4-6 4V8z" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function IconPlay() {
  return (
    <svg {...svgProps}>
      <path d="m8 5 11 7-11 7V5z" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Totoro head only — white fill for dark dock. */
export function IconAnime() {
  return (
    <svg
      viewBox="0 0 48 48"
      aria-hidden
      className="solo-dock-icon solo-dock-icon-anime"
    >
      {/* left ear */}
      <path
        fill="#fff"
        d="M14.2 18.5C12.4 10.2 15.8 2.4 18.1 1.1c1.1-.6 2.6 1.6 3.4 5.8.5 2.6.4 5.2.1 7.1l-7.4 4.5z"
      />
      {/* right ear */}
      <path
        fill="#fff"
        d="M33.8 18.5C35.6 10.2 32.2 2.4 29.9 1.1c-1.1-.6-2.6 1.6-3.4 5.8-.5 2.6-.4 5.2-.1 7.1l7.4 4.5z"
      />
      {/* head */}
      <ellipse cx="24" cy="28" rx="15.5" ry="14.5" fill="#fff" />
      {/* pupils */}
      <circle cx="17.5" cy="25" r="1.7" fill="#1a1a1a" />
      <circle cx="30.5" cy="25" r="1.7" fill="#1a1a1a" />
      {/* nose */}
      <ellipse cx="24" cy="28.2" rx="2.1" ry="1.45" fill="#1a1a1a" />
      {/* whiskers */}
      <g
        fill="none"
        stroke="#1a1a1a"
        strokeWidth="1.15"
        strokeLinecap="round"
        opacity="0.9"
      >
        <path d="M12.2 27.2H5.4" />
        <path d="M12.5 29.4H5.1" />
        <path d="M13.2 31.5H6.2" />
        <path d="M35.8 27.2h6.8" />
        <path d="M35.5 29.4h7.4" />
        <path d="M34.8 31.5h7" />
      </g>
    </svg>
  );
}
