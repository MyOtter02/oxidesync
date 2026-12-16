"use client";

import type { ReactNode } from "react";

import type { CatalogItem } from "@/lib/catalog";
import { useDragScroll } from "@/hooks/useDragScroll";
import { isWebOsBuild } from "@/lib/webos";
import { SoloMediaCard } from "./SoloMediaCard";

export interface SoloCategoryOption {
  id: string;
  label: string;
}

interface SoloMediaRowProps {
  title: string;
  items: CatalogItem[];
  ranked?: boolean;
  categories?: SoloCategoryOption[];
  activeCategory?: string;
  onCategoryChange?: (id: string) => void;
  /** Stable id for TV focus rail ordering */
  tvZone?: string;
  contentKind?: "anime" | "general";
  /** Trailing control inside the horizontal scroller (e.g. Load more). */
  endSlot?: ReactNode;
}

export function SoloMediaRow({
  title,
  items,
  ranked,
  categories,
  activeCategory,
  onCategoryChange,
  tvZone,
  contentKind,
  endSlot,
}: SoloMediaRowProps) {
  const tv = isWebOsBuild();
  const scrollerRef = useDragScroll<HTMLDivElement>({ enabled: !tv });
  const visible = ranked ? items.slice(0, 10) : items;
  const tagsZone = tvZone ? `${tvZone}-tags` : undefined;
  const cardsZone = tvZone ? `${tvZone}-cards` : tvZone;

  if (!visible.length && !categories?.length && !endSlot) return null;

  const showHeader = Boolean(title?.trim()) || Boolean(categories?.length);

  return (
    <section
      className={`solo-row ${ranked ? "solo-row-ranked" : ""}${
        showHeader ? "" : " solo-row-no-header"
      }`}
    >
      {showHeader && (
        <div className="solo-row-header">
          {title?.trim() ? <h2 className="solo-row-title">{title}</h2> : null}
          {categories && categories.length > 0 && (
            <div
              className="solo-segment"
              role="tablist"
              aria-label={`${title || "Row"} categories`}
              data-tv-zone={tagsZone}
            >
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  role="tab"
                  aria-selected={activeCategory === cat.id}
                  className={`solo-segment-item ${
                    activeCategory === cat.id ? "is-active" : ""
                  }`}
                  data-tv-card="1"
                  tabIndex={0}
                  onClick={() => onCategoryChange?.(cat.id)}
                  onFocus={() => {
                    if (tv) onCategoryChange?.(cat.id);
                  }}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      <div className="solo-row-track">
        <div
          ref={scrollerRef}
          className={`solo-row-scroller ${ranked ? "solo-row-scroller-ranked" : ""}`}
          data-tv-zone={cardsZone}
        >
          {visible.map((item, i) => (
            <SoloMediaCard
              key={`${item.media_type}-${item.id}`}
              item={item}
              rank={ranked ? i + 1 : undefined}
              size={ranked ? "ranked" : "normal"}
              contentKind={contentKind}
            />
          ))}
          {endSlot}
        </div>
      </div>
    </section>
  );
}
