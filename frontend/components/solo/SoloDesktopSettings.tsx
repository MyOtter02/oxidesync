"use client";

import { useEffect, useState } from "react";

import { IntegrationsSetup } from "@/components/solo/IntegrationsSetup";
import { PluginManager } from "@/components/solo/PluginManager";
import { SettingsHealthBanners } from "@/components/solo/SettingsHealthBanners";
import { IconProxy, IconTv } from "@/components/solo/SoloIcons";
import { ThemeSetup } from "@/components/solo/ThemeSetup";
import { TvProxyPanel } from "@/components/solo/TvProxyPanel";
import { TvSetup } from "@/components/solo/TvSetup";
import {
  resolveDesktopSettingsTab,
  type DesktopSettingsTab,
  type ResolvedDesktopSettingsTab,
} from "@/lib/desktopSettings";
import type { IntegrationId } from "@/lib/integrations";

interface SoloDesktopSettingsProps {
  open: boolean;
  onClose: () => void;
  /** Jump straight to a settings section when opened from a CTA. */
  initialTab?: DesktopSettingsTab;
  /** Open a specific Integrations card when the integrations tab is shown. */
  initialIntegration?: IntegrationId | null;
}

export function SoloDesktopSettings({
  open,
  onClose,
  initialTab = "integrations",
  initialIntegration = null,
}: SoloDesktopSettingsProps) {
  const [tab, setTab] = useState<ResolvedDesktopSettingsTab>(() =>
    resolveDesktopSettingsTab(initialTab)
  );
  const [deepIntegration, setDeepIntegration] = useState<IntegrationId | null>(
    initialIntegration
  );

  useEffect(() => {
    if (!open) return;
    setTab(resolveDesktopSettingsTab(initialTab));
    setDeepIntegration(initialIntegration);
  }, [open, initialTab, initialIntegration]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Nested plugin settings modal owns Escape — do not close Settings too.
      if (document.querySelector(".solo-plugin-prefs-overlay")) return;
      onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="solo-settings-overlay"
      role="dialog"
      aria-modal
      aria-label="Settings"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="solo-settings-panel">
        <header className="solo-settings-head">
          <div>
            <p className="solo-settings-kicker">Oxidesync</p>
            <h2 className="solo-settings-title">Settings</h2>
          </div>
          <button
            type="button"
            className="solo-btn-secondary"
            onClick={onClose}
          >
            Close
          </button>
        </header>

        <div className="solo-settings-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "integrations"}
            className={`solo-settings-tab ${
              tab === "integrations" ? "is-active" : ""
            }`}
            onClick={() => {
              setDeepIntegration(null);
              setTab("integrations");
            }}
          >
            Integrations
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "proxy"}
            className={`solo-settings-tab ${
              tab === "proxy" ? "is-active" : ""
            }`}
            onClick={() => setTab("proxy")}
          >
            <IconProxy />
            Proxy
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "tv"}
            className={`solo-settings-tab ${tab === "tv" ? "is-active" : ""}`}
            onClick={() => setTab("tv")}
          >
            <IconTv />
            TV setup
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "plugins"}
            className={`solo-settings-tab ${
              tab === "plugins" ? "is-active" : ""
            }`}
            onClick={() => setTab("plugins")}
          >
            Extensions
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "theme"}
            className={`solo-settings-tab ${
              tab === "theme" ? "is-active" : ""
            }`}
            onClick={() => setTab("theme")}
          >
            Themes
          </button>
        </div>

        <div className="solo-settings-body">
          <SettingsHealthBanners
            active={open}
            onGoTab={(next) => {
              setDeepIntegration(null);
              setTab(next);
            }}
          />
          {tab === "plugins" ? (
            <PluginManager />
          ) : tab === "theme" ? (
            <div className="solo-settings-section solo-settings-plugins">
              <ThemeSetup />
            </div>
          ) : tab === "integrations" ? (
            <div className="solo-settings-section solo-settings-plugins">
              <IntegrationsSetup initialIntegration={deepIntegration} />
            </div>
          ) : tab === "proxy" ? (
            <div className="solo-settings-section solo-settings-plugins solo-settings-proxy">
              <p className="solo-settings-lead">
                Start and manage the Mac TV proxy that streams to webOS.
                Chromium is required for stream resolve and recommended for TV
                proxy. Shared across all profiles on this device.
              </p>
              <TvProxyPanel />
            </div>
          ) : (
            <div className="solo-settings-section solo-settings-plugins">
              <p className="solo-settings-lead">
                Manage My TV and other home TVs, or add another set. TV setup is
                shared across all profiles on this device.
              </p>
              <TvSetup />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
