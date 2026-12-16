"use client";

import { SoloBookmarksPanel } from "@/components/solo/SoloBookmarksPanel";
import { SoloShell } from "@/components/solo/SoloShell";

export default function SoloBookmarksPage() {
  return (
    <SoloShell active="bookmarks" overlayHeader>
      <SoloBookmarksPanel />
    </SoloShell>
  );
}
