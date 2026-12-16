"use client";

import Image from "next/image";
import Link from "next/link";
import { List, X } from "@phosphor-icons/react";
import { useState } from "react";

const links = [
  { href: "#inside", label: "Inside" },
  { href: "#how", label: "How it works" },
  { href: "#why", label: "Why install" },
  { href: "#install", label: "Install" },
  {
    href: "https://github.com/WonderWeasel01/oxidesync",
    label: "GitHub",
    external: true,
  },
];

export function SiteNav() {
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-accent/20 bg-surface/80 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-3" onClick={() => setOpen(false)}>
          <Image
            src="/oxidelogo2.png"
            alt="Oxidesync"
            width={40}
            height={40}
            className="rounded-lg"
            priority
          />
          <span className="font-display text-sm font-bold uppercase tracking-[0.18em] text-white">
            Oxidesync
          </span>
        </Link>

        <nav className="hidden items-center gap-5 lg:flex">
          {links.map((link) =>
            link.external ? (
              <a
                key={link.href}
                href={link.href}
                target="_blank"
                rel="noreferrer"
                className="font-display text-[11px] font-bold uppercase tracking-wider text-gray-300 transition hover:text-white"
              >
                {link.label}
              </a>
            ) : (
              <a
                key={link.href}
                href={link.href}
                className="font-display text-[11px] font-bold uppercase tracking-wider text-gray-300 transition hover:text-white"
              >
                {link.label}
              </a>
            ),
          )}
          <a href="#install" className="ox-btn">
            Download
          </a>
        </nav>

        <button
          type="button"
          className="ox-btn-ghost px-3 py-2 lg:hidden"
          aria-label={open ? "Close menu" : "Open menu"}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? <X size={18} weight="bold" /> : <List size={18} weight="bold" />}
        </button>
      </div>

      {open ? (
        <div className="border-t border-accent/20 bg-surface px-4 py-4 lg:hidden">
          <div className="flex flex-col gap-3">
            {links.map((link) =>
              link.external ? (
                <a
                  key={link.href}
                  href={link.href}
                  target="_blank"
                  rel="noreferrer"
                  className="font-display text-xs font-bold uppercase tracking-wider text-gray-200"
                  onClick={() => setOpen(false)}
                >
                  {link.label}
                </a>
              ) : (
                <a
                  key={link.href}
                  href={link.href}
                  className="font-display text-xs font-bold uppercase tracking-wider text-gray-200"
                  onClick={() => setOpen(false)}
                >
                  {link.label}
                </a>
              ),
            )}
            <a href="#install" className="ox-btn w-full" onClick={() => setOpen(false)}>
              Download
            </a>
          </div>
        </div>
      ) : null}
    </header>
  );
}
