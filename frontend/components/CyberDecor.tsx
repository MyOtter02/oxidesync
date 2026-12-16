const STARS = [
  { top: "8%", left: "6%", delay: "0s" },
  { top: "14%", right: "10%", delay: "0.8s" },
  { top: "72%", left: "4%", delay: "1.4s" },
  { top: "82%", right: "8%", delay: "0.3s" },
  { top: "38%", left: "2%", delay: "2s" },
  { top: "55%", right: "3%", delay: "1.1s" },
];

export function CyberDecor() {
  return (
    <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden>
      {STARS.map((star, i) => (
        <span
          key={i}
          className="cyber-star"
          style={{
            top: star.top,
            left: star.left,
            right: star.right,
            animationDelay: star.delay,
          }}
        >
          ✦
        </span>
      ))}

      <p className="absolute left-[5%] top-[18%] font-mono text-[9px] uppercase tracking-[0.3em] text-accent/30">
        virtual_reality.exe
      </p>
      <p className="absolute bottom-[14%] right-[6%] font-mono text-[9px] uppercase tracking-[0.3em] text-accent/30">
        sync_protocol v2.0
      </p>

      <div className="absolute bottom-[6%] left-[5%] cyber-barcode rotate-90 origin-bottom-left">
        ||| || ||| | || |||
      </div>
      <div className="absolute right-[5%] top-[10%] cyber-barcode">
        RESTRICTED // CYBERWORLD
      </div>

      <div
        className="absolute left-1/2 top-[6%] h-16 w-16 -translate-x-1/2 border border-accent/20"
        style={{
          background:
            "repeating-linear-gradient(0deg, transparent, transparent 3px, rgba(43,80,192,0.06) 3px, rgba(43,80,192,0.06) 4px)",
        }}
      />
    </div>
  );
}
