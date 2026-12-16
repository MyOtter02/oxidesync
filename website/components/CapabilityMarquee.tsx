"use client";

import { motion, useReducedMotion } from "motion/react";

const items = [
  "Watch party",
  "Solo catalog",
  "Local files",
  "WebSocket sync",
  "Plugins",
  "Themes",
  "LG webOS",
  "Tauri desktop",
  "Open source",
  "Self-hosted",
];

export function CapabilityMarquee() {
  const reduce = useReducedMotion();
  const row = [...items, ...items];

  return (
    <section
      className="relative z-10 overflow-hidden border-y border-accent/20 bg-black/30 py-4"
      aria-label="Capabilities"
    >
      <motion.div
        className="flex w-max gap-8 whitespace-nowrap"
        animate={reduce ? undefined : { x: ["0%", "-50%"] }}
        transition={
          reduce
            ? undefined
            : { duration: 28, repeat: Infinity, ease: "linear" }
        }
      >
        {row.map((label, i) => (
          <span
            key={`${label}-${i}`}
            className="font-display text-xs font-bold uppercase tracking-[0.22em] text-accent-glow/80"
          >
            {label}
            <span className="ml-8 text-accent/40">/</span>
          </span>
        ))}
      </motion.div>
    </section>
  );
}
