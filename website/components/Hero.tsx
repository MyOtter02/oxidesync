"use client";

import Image from "next/image";
import {
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from "motion/react";
import { ArrowRight, Play } from "@phosphor-icons/react";
import { useRef } from "react";
import { MagneticButton } from "@/components/MagneticButton";

export function Hero() {
  const reduce = useReducedMotion();
  const frame = useRef<HTMLDivElement>(null);
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const rx = useSpring(useTransform(my, [-0.5, 0.5], [8, -8]), {
    stiffness: 120,
    damping: 18,
  });
  const ry = useSpring(useTransform(mx, [-0.5, 0.5], [-10, 10]), {
    stiffness: 120,
    damping: 18,
  });

  function onMove(e: React.MouseEvent) {
    if (reduce || !frame.current) return;
    const rect = frame.current.getBoundingClientRect();
    mx.set((e.clientX - rect.left) / rect.width - 0.5);
    my.set((e.clientY - rect.top) / rect.height - 0.5);
  }

  function onLeave() {
    mx.set(0);
    my.set(0);
  }

  return (
    <section className="relative overflow-hidden">
      <div className="relative z-10 mx-auto grid min-h-[calc(100dvh-4rem)] max-w-6xl items-center gap-10 px-4 pb-16 pt-10 sm:px-6 lg:grid-cols-[1fr_1.05fr] lg:pt-14">
        <motion.div
          initial={reduce ? false : { opacity: 0, y: 22 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
          className="relative z-10 max-w-xl"
        >
          <motion.div
            animate={reduce ? undefined : { y: [0, -8, 0] }}
            transition={{ duration: 5.5, repeat: Infinity, ease: "easeInOut" }}
            className="mb-5 w-fit"
          >
            <Image
              src="/oxidelogo2.png"
              alt="Oxidesync"
              width={220}
              height={220}
              className="h-auto w-[148px] drop-shadow-[0_0_40px_rgb(68_102_255_/_0.45)] sm:w-[180px]"
              priority
            />
          </motion.div>

          <h1 className="font-display text-4xl font-bold uppercase leading-[1.05] tracking-tight text-white sm:text-5xl lg:text-[3.35rem]">
            Your screen.
            <span className="ox-chrome-text block pb-1">Their sync.</span>
          </h1>
          <p className="mt-5 max-w-[38ch] text-lg leading-relaxed text-[color:var(--ox-text-muted)]">
            Self-hosted watch party and solo catalog. One HTTPS link for guests. Local files stay on your machine.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <MagneticButton href="#install">
              Install Oxidesync
              <ArrowRight size={16} weight="bold" />
            </MagneticButton>
            <MagneticButton href="#how" variant="ghost">
              <Play size={16} weight="fill" />
              How it works
            </MagneticButton>
          </div>
        </motion.div>

        <motion.div
          ref={frame}
          onMouseMove={onMove}
          onMouseLeave={onLeave}
          initial={reduce ? false : { opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.7, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
          className="relative"
          style={{ perspective: 1200 }}
        >
          {!reduce
            ? [0, 1, 2].map((i) => (
                <motion.span
                  key={i}
                  className="absolute rounded-full border border-accent/30"
                  style={{
                    width: 180 + i * 70,
                    height: 180 + i * 70,
                    left: "50%",
                    top: "48%",
                    marginLeft: -(90 + i * 35),
                    marginTop: -(90 + i * 35),
                  }}
                  animate={{ rotate: i % 2 === 0 ? 360 : -360 }}
                  transition={{
                    duration: 28 + i * 8,
                    repeat: Infinity,
                    ease: "linear",
                  }}
                />
              ))
            : null}

          <motion.div
            style={reduce ? undefined : { rotateX: rx, rotateY: ry }}
            className="ox-panel relative overflow-hidden shadow-cyber-glow"
          >
            <div className="flex items-center gap-2 border-b border-accent/30 bg-gradient-to-r from-accent/25 via-accent/10 to-accent/25 px-3 py-2">
              <span className="h-2.5 w-2.5 rounded-sm bg-red-500" />
              <span className="h-2.5 w-2.5 rounded-sm bg-yellow-400" />
              <span className="h-2.5 w-2.5 rounded-sm bg-green-500" />
              <motion.span
                className="ml-2 font-mono text-[10px] uppercase tracking-widest text-accent-glow"
                animate={reduce ? undefined : { opacity: [0.55, 1, 0.55] }}
                transition={{ duration: 2.4, repeat: Infinity }}
              >
                live room · synced
              </motion.span>
            </div>

            <div className="relative aspect-[16/10] bg-black">
              <Image
                src="/screenshots/solo-catalog.png"
                alt="Oxidesync solo catalog"
                fill
                className="object-cover object-top"
                sizes="(max-width: 1024px) 100vw, 560px"
                priority
              />
              <div className="absolute inset-0 bg-gradient-to-t from-surface via-transparent to-transparent" />

              <motion.div
                className="absolute bottom-4 left-4 right-4 flex items-center gap-3 rounded-xl border border-accent/30 bg-black/55 px-3 py-2 backdrop-blur-md"
                animate={reduce ? undefined : { y: [0, -4, 0] }}
                transition={{ duration: 3.2, repeat: Infinity, ease: "easeInOut" }}
              >
                <span className="relative flex h-2.5 w-2.5">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-accent-glow opacity-60" />
                  <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-accent-glow" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-display text-[10px] font-bold uppercase tracking-wider text-white">
                    Live catalog · watch party ready
                  </p>
                  <div className="mt-1 h-1 overflow-hidden rounded-full bg-white/10">
                    <motion.div
                      className="h-full rounded-full bg-accent-glow"
                      animate={reduce ? { width: "62%" } : { width: ["18%", "78%", "42%"] }}
                      transition={{ duration: 7, repeat: Infinity, ease: "easeInOut" }}
                    />
                  </div>
                </div>
              </motion.div>
            </div>
          </motion.div>
        </motion.div>
      </div>
    </section>
  );
}
