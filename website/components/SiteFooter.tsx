import Image from "next/image";

export function SiteFooter() {
  return (
    <footer className="relative z-10 border-t border-accent/20 px-4 py-10 sm:px-6">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <Image
            src="/oxidelogo2.png"
            alt=""
            width={36}
            height={36}
            className="rounded-md"
          />
          <div>
            <p className="font-display text-xs font-bold uppercase tracking-wider text-white">
              Oxidesync
            </p>
            <p className="text-sm text-[color:var(--ox-text-muted)]">
              MIT licensed. Self-hosted watch party.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-4 font-display text-[11px] font-bold uppercase tracking-wider text-gray-300">
          <a
            href="https://github.com/WonderWeasel01/oxidesync"
            target="_blank"
            rel="noreferrer"
            className="hover:text-white"
          >
            GitHub
          </a>
          <a href="#how" className="hover:text-white">
            How it works
          </a>
          <a href="#install" className="hover:text-white">
            Install
          </a>
        </div>
      </div>
    </footer>
  );
}
