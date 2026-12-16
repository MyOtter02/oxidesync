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

Remote arbitrary JS modules are **not** loaded by official builds. If you experiment in a fork:

- Prefer a **separate process** (e.g. macOS XPC), **WebAssembly**, or a **strict iframe / worker** with no Node/fs access.
- Grant only the permissions the manifest declares.
- Never give plugins unrestricted `fetch` to the local backend without an allowlist.

## User warning

Settings → Extensions always treats community installs as **third-party**. Users must confirm risk before install. A community link is **not** an Oxidesync endorsement.

## Core repo hygiene

Even for docs and community **links**, use DCO sign-off and required review on protected branches. See root [CONTRIBUTING.md](../../CONTRIBUTING.md) and [`.github/BRANCH_PROTECTION.md`](../../.github/BRANCH_PROTECTION.md).
