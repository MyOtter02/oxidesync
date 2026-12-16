"use client";

import { CODE_LENGTH } from "@/components/JoinCodeInput";

interface JoinCodeDisplayProps {
  code: string;
}

export function JoinCodeDisplay({ code }: JoinCodeDisplayProps) {
  const chars = code.padEnd(CODE_LENGTH, " ").split("").slice(0, CODE_LENGTH);

  return (
    <div className="flex w-full flex-row items-center gap-1.5 sm:gap-2">
      {chars.map((char, i) => (
        <div
          key={i}
          className="cyber-code-cell cyber-code-cell-filled border-accent/60 text-accent"
        >
          {char.trim() || "·"}
        </div>
      ))}
    </div>
  );
}
