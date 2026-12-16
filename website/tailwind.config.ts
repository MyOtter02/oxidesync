import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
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
        accent: {
          DEFAULT: "rgb(var(--ox-accent-rgb) / <alpha-value>)",
          hover: "var(--ox-accent-hover)",
          glow: "rgb(var(--ox-accent-glow-rgb) / <alpha-value>)",
        },
      },
      boxShadow: {
        "cyber-glow": "0 0 20px rgb(var(--ox-accent-glow-rgb) / 0.35)",
      },
      backgroundImage: {
        "cyber-chrome":
          "linear-gradient(180deg, #ffffff 0%, #b8c4e8 35%, var(--ox-accent) 100%)",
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
