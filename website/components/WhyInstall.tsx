"use client";

import { motion, useReducedMotion } from "motion/react";
import {
  ArrowRight,
  HardDrives,
  LockKey,
  Lightning,
  PuzzlePiece,
  ShareNetwork,
  Television,
} from "@phosphor-icons/react";
import { MagneticButton } from "@/components/MagneticButton";

const reasons = [
  {
    icon: LockKey,
    title: "Your files stay local",
    body: "Stream from disk. Guests get the party, not your library uploaded to someone else's cloud.",
  },
  {
    icon: ShareNetwork,
    title: "Guests need zero install",
    body: "Send one HTTPS link. Friends join in the browser and stay in sync with you.",
  },
  {
    icon: Lightning,
    title: "One desktop app",
    body: "Tauri packs Rust backend and UI. Double-click Oxidesync and host without terminal juggling.",
  },
  {
    icon: HardDrives,
    title: "Self-hosted by design",
    body: "Open source stack you can run, tunnel, and extend. No subscription gate on watching together.",
  },
  {
    icon: PuzzlePiece,
    title: "Plugins unlock play",
    body: "Solo catalog browses TMDB out of the box. Reviewed plugins add streams, TV proxy, and more.",
  },
  {
    icon: Television,
    title: "Desktop to LG TV",
    body: "Same catalog on the couch via webOS and the Mac TV proxy when you want the big screen.",
  },
];

export function WhyInstall() {
  const reduce = useReducedMotion();

  return (
    <section id="why" className="relative z-10 border-t border-accent/15 px-4 py-24 sm:px-6">
      <div className="mx-auto max-w-6xl">
        <motion.div
          initial={reduce ? false : { opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.4 }}
          transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
          className="max-w-2xl"
        >
          <h2 className="font-display text-2xl font-bold uppercase tracking-tight text-white sm:text-3xl">
            Why install it
          </h2>
          <p className="mt-3 text-base text-[color:var(--ox-text-muted)]">
            Built for nights where you want control: local media, realtime sync, and a stack you own.
          </p>
        </motion.div>

        <ul className="mt-12 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {reasons.map((item, i) => {
            const Icon = item.icon;
            return (
              <motion.li
                key={item.title}
                initial={reduce ? false : { opacity: 0, y: 24 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.3 }}
                transition={{
                  duration: 0.45,
                  delay: i * 0.05,
                  ease: [0.16, 1, 0.3, 1],
                }}
                whileHover={reduce ? undefined : { y: -6, scale: 1.01 }}
                className="ox-panel group relative overflow-hidden p-5"
              >
                <motion.div
                  className="pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full bg-accent/20 blur-2xl"
                  animate={
                    reduce
                      ? undefined
                      : { opacity: [0.25, 0.55, 0.25], scale: [1, 1.15, 1] }
                  }
                  transition={{
                    duration: 4 + (i % 3),
                    repeat: Infinity,
                    ease: "easeInOut",
                    delay: i * 0.2,
                  }}
                />
                <Icon
                  size={28}
                  weight="duotone"
                  className="relative text-accent-glow transition group-hover:scale-110"
                />
                <h3 className="relative mt-4 font-display text-sm font-bold uppercase tracking-wider text-white">
                  {item.title}
                </h3>
                <p className="relative mt-2 text-sm leading-relaxed text-[color:var(--ox-text-muted)]">
                  {item.body}
                </p>
              </motion.li>
            );
          })}
        </ul>

        <motion.div
          initial={reduce ? false : { opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.5 }}
          className="mt-10"
        >
          <MagneticButton href="#install">
            Get the desktop build
            <ArrowRight size={16} weight="bold" />
          </MagneticButton>
        </motion.div>
      </div>
    </section>
  );
}
