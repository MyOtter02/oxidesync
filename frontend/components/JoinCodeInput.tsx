"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export const CODE_LENGTH = 6;

interface JoinCodeInputProps {
  value: string;
  onChange: (code: string) => void;
  onComplete?: (code: string) => void;
  disabled?: boolean;
}

export function JoinCodeInput({
  value,
  onChange,
  onComplete,
  disabled = false,
}: JoinCodeInputProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [focused, setFocused] = useState(false);
  const chars = Array.from({ length: CODE_LENGTH }, (_, i) => value[i] ?? "");
  const activeIndex = Math.min(value.length, CODE_LENGTH - 1);

  const normalize = (raw: string) =>
    raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, CODE_LENGTH);

  const handleChange = useCallback(
    (raw: string) => {
      const next = normalize(raw);
      onChange(next);
      if (next.length === CODE_LENGTH) {
        onComplete?.(next);
      }
    },
    [onChange, onComplete]
  );

  const focusInput = () => {
    if (!disabled) inputRef.current?.focus();
  };

  useEffect(() => {
    focusInput();
  }, []);

  return (
    <div className="relative w-full">
      <input
        ref={inputRef}
        type="text"
        inputMode="text"
        autoComplete="one-time-code"
        autoCorrect="off"
        autoCapitalize="characters"
        spellCheck={false}
        disabled={disabled}
        value={value}
        maxLength={CODE_LENGTH}
        onChange={(e) => handleChange(e.target.value)}
        onFocus={() => {
          setFocused(true);
          const len = value.length;
          inputRef.current?.setSelectionRange(len, len);
        }}
        onBlur={() => setFocused(false)}
        className="absolute inset-0 z-10 cursor-text opacity-0"
        aria-label="Room code"
      />

      <div
        className="flex w-full flex-row items-center gap-1.5 sm:gap-2"
        onClick={focusInput}
        role="presentation"
      >
        {chars.map((char, i) => {
          const isActive = focused && i === activeIndex;
          return (
            <div
              key={i}
              className={`cyber-code-cell ${
                isActive
                  ? "cyber-code-cell-active"
                  : char
                    ? "cyber-code-cell-filled"
                    : "text-gray-600"
              }`}
            >
              {char}
              {isActive && !char && (
                <span className="absolute h-6 w-0.5 animate-pulse bg-accent sm:h-7" />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
