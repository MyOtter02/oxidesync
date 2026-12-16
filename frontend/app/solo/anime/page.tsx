"use client";

import { SoloCatalogBrowse } from "@/components/solo/SoloCatalogBrowse";

export default function SoloAnimePage() {
  return (
    <SoloCatalogBrowse
      active="anime"
      media="tv"
      mode="anime"
      title="Anime"
      subtitle="Browse anime series and movies, or jump into curated rows."
    />
  );
}
