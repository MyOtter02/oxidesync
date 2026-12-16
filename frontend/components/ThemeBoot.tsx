"use client";

import { useEffect } from "react";

import {
  applyUserCss,
  pushThemeToProxy,
  readStoredUserCss,
  resolveThemeSurface,
  saveAndApplyUserCss,
} from "@/lib/theme";
import {
  CUSTOM_THEME_ID,
  DEFAULT_THEME_ID,
  getThemeById,
  readActiveThemeId,
  storeActiveThemeId,
} from "@/lib/themeMarketplace";

/**
 * Re-apply stored custom CSS after hydration (boot script already injected it).
 * Bundled marketplace themes are refreshed from source so token updates ship
 * without requiring the user to re-select the theme.
 * Desktop and TV each resolve their own active theme.
 */
export function ThemeBoot() {
  useEffect(() => {
    const surface = resolveThemeSurface();
    let themeId = readActiveThemeId(surface);
    // Renamed marketplace id: animex → pastel-anime
    if (themeId === "animex") {
      themeId = "pastel-anime";
      storeActiveThemeId(themeId, surface);
    }
    // Default must wipe overrides — never keep a leftover Pastel/sidebar skin.
    if (themeId === DEFAULT_THEME_ID) {
      saveAndApplyUserCss("", surface);
      return;
    }
    if (themeId !== CUSTOM_THEME_ID) {
      const bundled = getThemeById(themeId);
      if (bundled?.css) {
        saveAndApplyUserCss(bundled.css, surface);
        return;
      }
    }
    applyUserCss(readStoredUserCss(surface));
    // Publish desktop accent for the TV launcher (even if this session is TV).
    void pushThemeToProxy({
      css: readStoredUserCss("desktop"),
      themeId: readActiveThemeId("desktop"),
    });
  }, []);

  return null;
}
