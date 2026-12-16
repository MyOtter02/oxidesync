"use client";

import Image from "next/image";
import { motion, useReducedMotion } from "motion/react";
import {
  Desktop,
  PuzzlePiece,
  Television,
  UsersThree,
} from "@phosphor-icons/react";

const tiles = [
  {
    icon: UsersThree,
    title: "Watch party",
    body: "Host plays. Guests lock to the same timeline over WebSocket.",
    span: "md:col-span-2",
    image: "/screenshots/watch-party-setup.png",
    imageAlt: "Watch party setup modal",
  },
  {
    icon: Desktop,
    title: "Desktop app",
    body: "One macOS build. Rust backend and UI in a single click.",
    span: "",
    image: "/screenshots/movies-top10.png",
    imageAlt: "Movies catalog Top 10",
  },
  {
    icon: PuzzlePiece,
    title: "Title sheets",
    body: "Posters, ratings, genres, and trailer playback from the catalog.",
    span: "",
    image: "/screenshots/title-modal.png",
    imageAlt: "Title details modal",
  },
  {
    icon: Television,
    title: "Playback",
    body: "Fullscreen player for trailers and streams inside the same shell.",
    span: "md:col-span-2",
    image: "/screenshots/trailer-player.png",
    imageAlt: "In-app trailer player",
  },
];

export function Features() {
  const reduce = useReducedMotion();

  return (
    <section id="features" className="relative z-10 border-t border-accent/15 px-4 py-24 sm:px-6">
      <div className="mx-auto max-w-6xl">
        <motion.div
          initial={reduce ? false : { opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.4 }}
          transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
        >
          <h2 className="font-display text-2xl font-bold uppercase tracking-tight text-white sm:text-3xl">
            Everything in one stack
          </h2>
          <p className="mt-3 max-w-[48ch] text-base text-[color:var(--ox-text-muted)]">
            Party nights, solo browsing, and playback. Same dark cyber shell as the desktop app.
          </p>
        </motion.div>

        <div className="mt-12 grid gap-4 md:grid-cols-3">
          {tiles.map((tile, i) => {
            const Icon = tile.icon;
            return (
              <motion.article
                key={tile.title}
                initial={reduce ? false : { opacity: 0, y: 22 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.25 }}
                transition={{
                  duration: 0.5,
                  delay: i * 0.06,
                  ease: [0.16, 1, 0.3, 1],
                }}
                whileHover={reduce ? undefined : { y: -4 }}
                className={`ox-panel relative overflow-hidden p-4 sm:p-5 ${tile.span}`}
              >
                <div className="relative mb-4 aspect-[16/10] overflow-hidden rounded-xl border border-accent/25">
                  <Image
                    src={tile.image}
                    alt={tile.imageAlt}
                    fill
                    className="object-cover object-top"
                    sizes="(max-width: 768px) 100vw, 640px"
                  />
                  {!reduce ? (
                    <motion.div
                      className="absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-white/10 to-transparent"
                      animate={{ left: ["-30%", "110%"] }}
                      transition={{
                        duration: 3.8,
                        repeat: Infinity,
                        ease: "easeInOut",
                        repeatDelay: 1.2,
                      }}
                    />
                  ) : null}
                </div>

                <Icon size={26} weight="duotone" className="text-accent-glow" />
                <h3 className="mt-3 font-display text-sm font-bold uppercase tracking-wider text-white">
                  {tile.title}
                </h3>
                <p className="mt-2 max-w-[42ch] text-sm leading-relaxed text-[color:var(--ox-text-muted)]">
                  {tile.body}
                </p>
              </motion.article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
