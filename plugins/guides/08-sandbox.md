**Guides: English only.**

# Sandbox & permissions

Goal: limit what **code Oxidesync has not authored** can do.

## Declarative plugins (supported community path)

Declarative plugins supply HTTPS URL templates only. The host:

- Builds embed URLs from templates (`resolve`).
- Loads embeds in the existing player iframe (third-party page, separate origin).
- Does **not** execute plugin JavaScript inside the Oxidesync renderer.

Declared permissions (informational + future enforcement):

| Permission | Meaning |
|------------|---------|
| `resolve-https` | May contribute HTTPS embed URL templates |
| `embed-frame` | May be shown in the video iframe |
| `upstream-json` | May use `/api/upstream-json` for hosts listed in `upstreamHosts` |
| `intro-skip-api` | May expose an intro-skip HTTP API base for the Mac TV proxy |

Omit permissions you do not need. The host should refuse capabilities that require undeclared permissions as enforcement lands.

## Custom modules

Remote arbitrary JS from random URLs is **not** loaded. Bundled modules under `plugins/catalog/<id>/module/` only load when wired in the frontend — see [07-builtin](./07-builtin.md#when-a-module-is-required--edit-these-frontend-files):

- Edit `frontend/lib/plugins/moduleLoaders.ts`
- Edit `frontend/lib/plugins/plugin-modules.d.ts` when needed

When you ship a module:

- Prefer a **strict iframe / worker**, **WebAssembly**, or a **separate process** (e.g. macOS XPC) with no ambient Node/fs access.
- Grant only the permissions the manifest declares.
- Never give plugins unrestricted `fetch` to the local backend without an allowlist.

## User warning

Settings → Extensions always treats community installs as **third-party**. Users must confirm risk before install. A catalog plugin is **not** an Oxidesync endorsement.

## Core repo hygiene

Use DCO sign-off and required review on protected branches. See root [CONTRIBUTING.md](../../CONTRIBUTING.md) and [`.github/BRANCH_PROTECTION.md`](../../.github/BRANCH_PROTECTION.md).
