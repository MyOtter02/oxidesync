"use client";

import { useEffect, useState } from "react";

import {
  NgrokSetup,
  getStoredNgrokToken,
} from "@/components/NgrokSetup";
import { AnilistSetup } from "@/components/solo/AnilistSetup";
import { LetterboxdSetup } from "@/components/solo/LetterboxdSetup";
import {
  INTEGRATIONS,
  type IntegrationId,
  type IntegrationManifest,
  getIntegrationById,
} from "@/lib/integrations";
import { getLetterboxdUsername } from "@/lib/letterboxd";
import { openExternal } from "@/lib/openExternal";

function IntegrationCardBanner({
  integration,
}: {
  integration: IntegrationManifest;
}) {
  const letter = (integration.name.trim()[0] || "?").toUpperCase();
  return (
    <div
      className="solo-integration-card-banner"
      style={
        {
          "--integration-accent": integration.accent,
          "--integration-accent-soft": integration.accentSoft,
        } as React.CSSProperties
      }
    >
      <span className="solo-integration-header-bg" aria-hidden />
      <span className="solo-integration-icon" aria-hidden>
        {letter}
      </span>
    </div>
  );
}

function statusFor(id: IntegrationId): { label: string; linked: boolean } {
  if (id === "letterboxd") {
    const user = getLetterboxdUsername().trim();
    return user
      ? { label: `Linked @${user}`, linked: true }
      : { label: "Not linked", linked: false };
  }
  if (id === "ngrok") {
    const ready = getStoredNgrokToken().trim().length > 0;
    return ready
      ? { label: "Token ready", linked: true }
      : { label: "Not set up", linked: false };
  }
  return { label: "Catalog active", linked: true };
}

function IntegrationDetailBody({ id }: { id: IntegrationId }) {
  const [ngrokToken, setNgrokToken] = useState("");

  useEffect(() => {
    if (id !== "ngrok") return;
    setNgrokToken(getStoredNgrokToken());
  }, [id]);

  if (id === "letterboxd") return <LetterboxdSetup />;
  if (id === "anilist") return <AnilistSetup />;
  return (
    <NgrokSetup
      value={ngrokToken}
      onChange={setNgrokToken}
      variant="settings"
    />
  );
}

interface IntegrationsSetupProps {
  /** Open a specific card when settings deep-links here. */
  initialIntegration?: IntegrationId | null;
}

export function IntegrationsSetup({
  initialIntegration = null,
}: IntegrationsSetupProps) {
  const [selectedId, setSelectedId] = useState<IntegrationId | null>(
    initialIntegration
  );
  const selected = selectedId ? getIntegrationById(selectedId) : null;

  useEffect(() => {
    setSelectedId(initialIntegration);
  }, [initialIntegration]);

  if (selected) {
    return (
      <div className="solo-integrations">
        <button
          type="button"
          className="solo-integrations-back"
          onClick={() => setSelectedId(null)}
        >
          ← All integrations
        </button>

        <header className="solo-integrations-detail-head">
          <div
            className="solo-integrations-detail-brand"
            style={
              {
                "--integration-accent": selected.accent,
                "--integration-accent-soft": selected.accentSoft,
              } as React.CSSProperties
            }
          >
            <span className="solo-integrations-detail-icon" aria-hidden>
              {(selected.name.trim()[0] || "?").toUpperCase()}
            </span>
            <div>
              <p className="solo-integrations-detail-kicker">
                {selected.tagline}
              </p>
              <h3 className="solo-integrations-detail-title">{selected.name}</h3>
            </div>
          </div>
          <button
            type="button"
            className="solo-settings-text-link"
            onClick={() => void openExternal(selected.homepage)}
          >
            Open site →
          </button>
        </header>

        <p className="solo-settings-lead">{selected.description}</p>

        <p className="solo-integrations-scope">
          {selected.scope === "profile"
            ? "Per profile: each Oxidesync profile keeps its own link."
            : "Device-wide: works for every profile on this device."}
        </p>

        <IntegrationDetailBody id={selected.id} />
      </div>
    );
  }

  return (
    <div className="solo-integrations">
      <p className="solo-settings-lead">
        Connect services for sharing, catalogs, and library sync. Open a card
        for details and setup steps.
      </p>

      <ul className="solo-integration-list">
        {INTEGRATIONS.map((integration) => {
          const status = statusFor(integration.id);
          return (
            <li key={integration.id}>
              <button
                type="button"
                className="solo-integration-card"
                onClick={() => setSelectedId(integration.id)}
                style={
                  {
                    "--integration-accent": integration.accent,
                    "--integration-accent-soft": integration.accentSoft,
                  } as React.CSSProperties
                }
              >
                <IntegrationCardBanner integration={integration} />
                <div className="solo-integration-card-main">
                  <div className="solo-integration-card-head">
                    <h3 className="solo-integration-name">{integration.name}</h3>
                    <span
                      className={`solo-plugin-badge${
                        status.linked ? " is-active" : ""
                      }`}
                    >
                      {status.label}
                    </span>
                  </div>
                  <p className="solo-integration-tagline">{integration.tagline}</p>
                  <p className="solo-integration-desc">
                    {integration.description}
                  </p>
                  <ul
                    className="solo-plugin-caps"
                    aria-label={`${integration.name} features`}
                  >
                    {integration.caps.map((cap) => (
                      <li key={cap} className="solo-plugin-cap">
                        <span className="solo-plugin-cap-mark" aria-hidden>
                          ✓
                        </span>
                        {cap}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="solo-integration-card-actions">
                  <span className="solo-btn-secondary solo-integration-more">
                    More info &amp; setup
                  </span>
                </div>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
