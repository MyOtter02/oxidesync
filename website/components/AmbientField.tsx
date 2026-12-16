"use client";

import { motion, useReducedMotion } from "motion/react";
import { useMemo } from "react";

const ORBS = [
  { size: 420, x: "8%", y: "12%", color: "rgb(43 80 192 / 0.22)", dur: 18 },
  { size: 320, x: "72%", y: "8%", color: "rgb(68 102 255 / 0.18)", dur: 22 },
  { size: 280, x: "55%", y: "62%", color: "rgb(62 166 255 / 0.12)", dur: 16 },
  { size: 200, x: "18%", y: "70%", color: "rgb(43 80 192 / 0.16)", dur: 20 },
];

export function AmbientField() {
  const reduce = useReducedMotion();
  const dots = useMemo(
    () =>
      Array.from({ length: 28 }, (_, i) => ({
        id: i,
        left: `${(i * 37) % 100}%`,
        top: `${(i * 53) % 100}%`,
        delay: (i % 7) * 0.35,
        duration: 4 + (i % 5),
        size: 2 + (i % 3),
      })),
    [],
  );

  return (
    <div
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
      aria-hidden
    >
      <div className="absolute inset-0 bg-cyber-grid bg-grid opacity-60" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgb(43_80_192_/_0.18),transparent_55%)]" />

      {ORBS.map((orb, i) => (
        <motion.div
          key={i}
          className="absolute rounded-full blur-3xl"
          style={{
            width: orb.size,
            height: orb.size,
            left: orb.x,
            top: orb.y,
            background: orb.color,
          }}
          animate={
            reduce
              ? undefined
              : {
                  x: [0, 40, -20, 0],
                  y: [0, -30, 25, 0],
                  scale: [1, 1.08, 0.96, 1],
                }
          }
          transition={{
            duration: orb.dur,
            repeat: Infinity,
            ease: "easeInOut",
          }}
        />
      ))}

      {!reduce
        ? dots.map((dot) => (
            <motion.span
              key={dot.id}
              className="absolute rounded-full bg-accent-glow/70"
              style={{
                left: dot.left,
                top: dot.top,
                width: dot.size,
                height: dot.size,
              }}
              animate={{ opacity: [0.15, 0.9, 0.15], y: [0, -12, 0] }}
              transition={{
                duration: dot.duration,
                delay: dot.delay,
                repeat: Infinity,
                ease: "easeInOut",
              }}
            />
          ))
        : null}

      {!reduce ? (
        <motion.div
          className="absolute inset-x-0 h-px bg-gradient-to-r from-transparent via-accent-glow/40 to-transparent"
          animate={{ top: ["0%", "100%"] }}
          transition={{ duration: 9, repeat: Infinity, ease: "linear" }}
        />
      ) : null}
    </div>
  );
}
