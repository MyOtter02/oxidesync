"use client";

import { SoloCatalogBrowse } from "@/components/solo/SoloCatalogBrowse";

export default function SoloTvPage() {
  return (
    <SoloCatalogBrowse
      active="tv"
      media="tv"
      title="TV"
      subtitle="Browse series by popularity, rating, or genre."
    />
  );
}
