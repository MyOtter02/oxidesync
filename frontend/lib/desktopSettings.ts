import {
  isIntegrationId,
  type IntegrationId,
} from "@/lib/integrations";

export type DesktopSettingsTab =
  | "general"
  | "proxy"
  | "tv"
  | "integrations"
  /** @deprecated Use "integrations". Kept so old CTAs still open the right tab. */
  | "letterboxd"
  | "plugins"
  | "theme";

export type ResolvedDesktopSettingsTab = Exclude<
  DesktopSettingsTab,
  "letterboxd" | "general"
>;

export type OpenDesktopSettingsDetail = {
  tab?: DesktopSettingsTab;
  /** Jump into a specific Integrations card when tab resolves to integrations. */
  integration?: IntegrationId;
};

/** Normalize legacy tab ids (e.g. letterboxd / general → integrations). */
export function resolveDesktopSettingsTab(
  tab: DesktopSettingsTab | undefined
): ResolvedDesktopSettingsTab {
  if (
    tab === "letterboxd" ||
    tab === "integrations" ||
    tab === "general"
  ) {
    return "integrations";
  }
  if (
    tab === "tv" ||
    tab === "proxy" ||
    tab === "plugins" ||
    tab === "theme"
  ) {
    return tab;
  }
  return "integrations";
}

/** Which Integrations card to open for a legacy / deep-link tab. */
export function resolveDesktopSettingsIntegration(
  detail?: OpenDesktopSettingsDetail | null
): IntegrationId | null {
  if (detail?.integration && isIntegrationId(detail.integration)) {
    return detail.integration;
  }
  if (detail?.tab === "letterboxd") return "letterboxd";
  if (detail?.tab === "general") return "ngrok";
  return null;
}

/** Open desktop settings from anywhere (e.g. Share party needs ngrok). */
export function openDesktopSettings(
  tab: DesktopSettingsTab = "integrations",
  opts?: { integration?: IntegrationId }
) {
  if (typeof window === "undefined") return;
  const detail: OpenDesktopSettingsDetail = {
    tab: resolveDesktopSettingsTab(tab),
    integration:
      opts?.integration ??
      resolveDesktopSettingsIntegration({ tab, integration: opts?.integration }) ??
      undefined,
  };
  window.dispatchEvent(
    new CustomEvent("oxide-open-settings", { detail })
  );
}
