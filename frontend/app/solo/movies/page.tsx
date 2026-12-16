"use client";

import { SoloCatalogBrowse } from "@/components/solo/SoloCatalogBrowse";

export default function SoloMoviesPage() {
  return (
    <SoloCatalogBrowse
      active="movies"
      media="movie"
      title="Movies"
      subtitle="Browse the catalog by popularity, rating, or genre."
    />
  );
}
