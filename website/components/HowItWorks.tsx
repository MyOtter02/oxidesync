"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  LinkSimple,
  MonitorPlay,
  UsersThree,
  WifiHigh,
} from "@phosphor-icons/react";
import { useEffect, useState } from "react";

const steps = [
  {
    id: "host",
    title: "You host",
    body: "Open Oxidesync on your Mac. Pick a local file, YouTube/HLS link, or catalog title.",
    icon: MonitorPlay,
    detail: "Backend + UI run together. No separate servers to babysit.",
  },
  {
    id: "link",
    title: "Share one link",
    body: "Tunnel HTTPS (Cloudflare / ngrok). Guests open the invite in any browser.",
    icon: LinkSimple,
    detail: "No guest install. No account wall. Just the room URL.",
  },
  {
    id: "sync",
    title: "Everyone syncs",
    body: "Play, pause, and seek stay locked over WebSocket so the room watches together.",
    icon: WifiHigh,
    detail: "Host controls playback. Chat rides the same realtime channel.",
  },
  {
    id: "party",
    title: "Keep watching",
    body: "Solo catalog for browsing. Plugins unlock streams. Themes restyle the whole UI.",
    icon: UsersThree,
    detail: "Same stack for party night, solo nights, and LG webOS TV.",
  },
];

function SyncDemo({ active }: { active: number }) {
  const reduce = useReducedMotion();
  const guests = ["Alex", "Sam", "Kai"];

  return (
    <div className="ox-panel relative overflow-hidden p-5 sm:p-6">
      <div className="mb-4 flex items-center justify-between gap-3">
        <p className="font-display text-[11px] font-bold uppercase tracking-wider text-accent-glow">
          Room simulation
        </p>
        <motion.span
          key={active}
          initial={reduce ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          className="font-mono text-[10px] uppercase tracking-widest text-gray-400"
        >
          step {active + 1}
        </motion.span>
      </div>

      <div className="relative aspect-[16/10] overflow-hidden rounded-xl border border-accent/25 bg-black/70">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgb(68_102_255_/_0.25),transparent_50%)]" />
        <AnimatePresence mode="wait">
          <motion.div
            key={active}
            initial={reduce ? false : { opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={reduce ? undefined : { opacity: 0, scale: 1.02 }}
            transition={{ duration: 0.35 }}
            className="absolute inset-0 flex flex-col justify-between p-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-display text-xs font-bold uppercase tracking-wider text-white">
                  {steps[active].title}
                </p>
                <p className="mt-1 max-w-[28ch] text-sm text-[color:var(--ox-text-muted)]">
                  {steps[active].detail}
                </p>
              </div>
              {active >= 1 ? (
                <motion.div
                  className="rounded-full border border-accent/40 bg-accent/20 px-3 py-1 font-mono text-[10px] text-accent-glow"
                  animate={reduce ? undefined : { opacity: [0.5, 1, 0.5] }}
                  transition={{ duration: 1.6, repeat: Infinity }}
                >
                  https://watch…
                </motion.div>
              ) : null}
            </div>

            <div className="space-y-3">
              <div className="h-2 overflow-hidden rounded-full bg-white/10">
                <motion.div
                  className="h-full rounded-full bg-accent"
                  animate={
                    reduce
                      ? { width: active >= 2 ? "64%" : "28%" }
                      : {
                          width:
                            active >= 2
                              ? ["20%", "72%", "55%"]
                              : ["8%", "28%", "16%"],
                        }
                  }
                  transition={{ duration: 4.5, repeat: Infinity, ease: "easeInOut" }}
                />
              </div>

              <div className="flex flex-wrap gap-2">
                <span className="rounded-lg border border-accent/40 bg-accent/25 px-2.5 py-1 font-display text-[10px] font-bold uppercase tracking-wider text-white">
                  Host
                </span>
                {guests.map((g, i) => (
                  <motion.span
                    key={g}
                    className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 font-display text-[10px] font-bold uppercase tracking-wider text-gray-200"
                    initial={false}
                    animate={{
                      opacity: active >= 2 ? 1 : 0.25,
                      y: active >= 2 && !reduce ? [0, -2, 0] : 0,
                    }}
                    transition={{
                      opacity: { duration: 0.3 },
                      y: {
                        duration: 2 + i * 0.3,
                        repeat: Infinity,
                        ease: "easeInOut",
                        delay: i * 0.2,
                      },
                    }}
                  >
                    {g}
                  </motion.span>
                ))}
              </div>
            </div>
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

export function HowItWorks() {
  const reduce = useReducedMotion();
  const [active, setActive] = useState(0);

  useEffect(() => {
    if (reduce) return;
    const id = window.setInterval(() => {
      setActive((prev) => (prev + 1) % steps.length);
    }, 3800);
    return () => window.clearInterval(id);
  }, [reduce]);

  return (
    <section id="how" className="relative z-10 border-t border-accent/15 px-4 py-24 sm:px-6">
      <div className="mx-auto max-w-6xl">
        <motion.div
          initial={reduce ? false : { opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.4 }}
          transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
        >
          <h2 className="font-display text-2xl font-bold uppercase tracking-tight text-white sm:text-3xl">
            How Oxidesync works
          </h2>
          <p className="mt-3 max-w-[52ch] text-base text-[color:var(--ox-text-muted)]">
            A local host, one shareable link, and realtime sync. Click a step or watch it cycle.
          </p>
        </motion.div>

        <div className="mt-12 grid gap-8 lg:grid-cols-[0.95fr_1.05fr] lg:items-start">
          <ol className="space-y-3">
            {steps.map((step, i) => {
              const Icon = step.icon;
              const on = i === active;
              return (
                <motion.li key={step.id} layout>
                  <button
                    type="button"
                    onClick={() => setActive(i)}
                    className={`w-full rounded-2xl border px-4 py-4 text-left transition ${
                      on
                        ? "border-accent/50 bg-accent/15 shadow-cyber-glow"
                        : "border-accent/20 bg-surface-raised/60 hover:border-accent/35"
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <span
                        className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${
                          on
                            ? "border-accent/50 bg-accent/30 text-white"
                            : "border-accent/25 bg-black/30 text-accent-glow"
                        }`}
                      >
                        <Icon size={18} weight="duotone" />
                      </span>
                      <div>
                        <p className="font-display text-sm font-bold uppercase tracking-wider text-white">
                          {step.title}
                        </p>
                        <p className="mt-1 text-sm leading-relaxed text-[color:var(--ox-text-muted)]">
                          {step.body}
                        </p>
                      </div>
                    </div>
                  </button>
                </motion.li>
              );
            })}
          </ol>

          <SyncDemo active={active} />
        </div>
      </div>
    </section>
  );
}
