"use client";

import { SoloHomeCatalog } from "@/components/solo/SoloHomeCatalog";
import { SoloShell } from "@/components/solo/SoloShell";

export default function SoloHomePage() {
  return (
    <SoloShell active="home" overlayHeader>
      <SoloHomeCatalog />
    </SoloShell>
  );
}
