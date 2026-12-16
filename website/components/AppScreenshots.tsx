"use client";

import Image from "next/image";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useState } from "react";

const shots = [
  {
    id: "catalog",
    src: "/screenshots/solo-catalog.png",
    title: "Solo catalog",
    body: "Hero carousel, continue watching, and rows of movies and TV.",
  },
  {
    id: "watching",
    src: "/screenshots/continue-watching.png",
    title: "Continue watching",
    body: "Pick up mid-title with progress baked into the row.",
  },
  {
    id: "party",
    src: "/screenshots/watch-party-menu.png",
    title: "Watch party",
    body: "Host or join from the top bar without leaving the catalog.",
  },
  {
    id: "setup",
    src: "/screenshots/watch-party-setup.png",
    title: "Party setup",
    body: "Start a room, tunnel with ngrok, share one HTTPS link.",
  },
  {
    id: "title",
    src: "/screenshots/title-modal.png",
    title: "Title details",
    body: "Poster, metadata, genres, and trailer from the catalog.",
  },
  {
    id: "player",
    src: "/screenshots/trailer-player.png",
    title: "Player",
    body: "Fullscreen playback for trailers and streams inside the app.",
  },
];

export function AppScreenshots() {
  const reduce = useReducedMotion();
  const [active, setActive] = useState(0);
  const current = shots[active];

  return (
    <section id="inside" className="relative z-10 border-t border-accent/15 px-4 py-24 sm:px-6">
      <div className="mx-auto max-w-6xl">
        <motion.div
          initial={reduce ? false : { opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.35 }}
          transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
        >
          <h2 className="font-display text-2xl font-bold uppercase tracking-tight text-white sm:text-3xl">
            Inside the app
          </h2>
          <p className="mt-3 max-w-[52ch] text-base text-[color:var(--ox-text-muted)]">
            Real screens from Oxidesync: catalog, watch party, title sheets, and playback.
          </p>
        </motion.div>

        <div className="mt-10 grid gap-6 lg:grid-cols-[0.9fr_1.1fr] lg:items-start">
          <ul className="flex flex-col gap-2">
            {shots.map((shot, i) => {
              const on = i === active;
              return (
                <li key={shot.id}>
                  <button
                    type="button"
                    onClick={() => setActive(i)}
                    className={`w-full rounded-2xl border px-4 py-3 text-left transition ${
                      on
                        ? "border-accent/50 bg-accent/15 shadow-cyber-glow"
                        : "border-accent/20 bg-surface-raised/50 hover:border-accent/35"
                    }`}
                  >
                    <p className="font-display text-xs font-bold uppercase tracking-wider text-white">
                      {shot.title}
                    </p>
                    <p className="mt-1 text-sm text-[color:var(--ox-text-muted)]">{shot.body}</p>
                  </button>
                </li>
              );
            })}
          </ul>

          <div className="ox-panel overflow-hidden p-2 sm:p-3">
            <div className="relative aspect-[16/10] overflow-hidden rounded-xl bg-black">
              <AnimatePresence mode="wait">
                <motion.div
                  key={current.id}
                  initial={reduce ? false : { opacity: 0, scale: 1.02 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={reduce ? undefined : { opacity: 0, scale: 0.99 }}
                  transition={{ duration: 0.35 }}
                  className="absolute inset-0"
                >
                  <Image
                    src={current.src}
                    alt={current.title}
                    fill
                    className="object-cover object-top"
                    sizes="(max-width: 1024px) 100vw, 640px"
                    priority={active === 0}
                  />
                </motion.div>
              </AnimatePresence>
            </div>
            <p className="mt-3 px-2 pb-1 font-mono text-[10px] uppercase tracking-widest text-accent-glow">
              {current.title}
            </p>
          </div>
        </div>

        <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {shots.map((shot, i) => (
            <motion.button
              key={shot.id}
              type="button"
              onClick={() => setActive(i)}
              initial={reduce ? false : { opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.4, delay: i * 0.04 }}
              whileHover={reduce ? undefined : { y: -4 }}
              className={`ox-panel overflow-hidden text-left ${
                i === active ? "ring-1 ring-accent/60" : ""
              }`}
            >
              <div className="relative aspect-[16/10]">
                <Image
                  src={shot.src}
                  alt=""
                  fill
                  className="object-cover object-top"
                  sizes="(max-width: 768px) 100vw, 33vw"
                />
              </div>
            </motion.button>
          ))}
        </div>
      </div>
    </section>
  );
}
