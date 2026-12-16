import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        display: ["var(--font-orbitron)", "system-ui", "sans-serif"],
        body: ["var(--font-rajdhani)", "system-ui", "sans-serif"],
        mono: ["var(--font-ibm-plex-mono)", "ui-monospace", "monospace"],
      },
      colors: {
        surface: {
          DEFAULT: "rgb(var(--ox-surface-rgb) / <alpha-value>)",
          raised: "rgb(var(--ox-surface-raised-rgb) / <alpha-value>)",
          overlay: "rgb(var(--ox-surface-overlay-rgb) / <alpha-value>)",
        },
        cyber: {
          bg: "var(--ox-bg)",
          panel: "var(--ox-surface-raised)",
          blue: "var(--ox-accent)",
          "blue-light": "var(--ox-accent-glow)",
          /* Keep original chrome/periwinkle, not accent-soft (too cyan) */
          periwinkle: "#8899FF",
          chrome: "#8899cc",
          black: "#0a0a0a",
        },
        accent: {
          DEFAULT: "rgb(var(--ox-accent-rgb) / <alpha-value>)",
          hover: "var(--ox-accent-hover)",
          glow: "rgb(var(--ox-accent-glow-rgb) / <alpha-value>)",
        },
      },
      boxShadow: {
        cyber: "4px 4px 0 0 var(--ox-bg)",
        "cyber-sm": "2px 2px 0 0 var(--ox-bg)",
        "cyber-glow":
          "0 0 20px rgb(var(--ox-accent-glow-rgb) / 0.35)",
        "cyber-inset": "inset 0 0 0 2px var(--ox-bg)",
      },
      backgroundImage: {
        "cyber-chrome":
          "linear-gradient(180deg, #ffffff 0%, #b8c4e8 35%, var(--ox-accent) 100%)",
        "cyber-title":
          "linear-gradient(90deg, var(--ox-accent) 0%, var(--ox-accent-glow) 50%, var(--ox-accent) 100%)",
        "cyber-grid":
          "linear-gradient(rgb(var(--ox-accent-glow-rgb) / 0.04) 1px, transparent 1px), linear-gradient(90deg, rgb(var(--ox-accent-glow-rgb) / 0.04) 1px, transparent 1px)",
      },
      backgroundSize: {
        grid: "24px 24px",
      },
    },
  },
  plugins: [],
};

export default config;
