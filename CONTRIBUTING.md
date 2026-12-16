# Contributing to Oxidesync (core)

Thank you for helping with the **core app** (catalog UI, TV proxy host, themes shell, docs).

## Plugins are not merged here

**Do not** open pull requests that add stream plugin implementations under `plugins/catalog/<id>/` (except improving the `example-declarative` **template**).

- Plugin authors publish in **their own** repositories.
- Users install plugins in-app at their own risk.
- Optional: PR **link-only** metadata to [`plugins/community.json`](plugins/community.json) (not endorsement).

See [`plugins/guides/CONTRIBUTING.md`](plugins/guides/CONTRIBUTING.md).

## DCO (Developer Certificate of Origin)

Every commit in a PR must include:

```text
Signed-off-by: Your Name <your@email.example>
```

Use `git commit -s` so Git adds it for you. By signing off you confirm the [DCO 1.1](https://developercertificate.org/) — you have the right to submit the contribution.

## Pull requests

1. Fork and branch from `main`.
2. Keep changes focused; English for user-facing strings and docs.
3. Sign off commits (`-s`).
4. Expect review from CODEOWNERS before merge.

## Themes

Theme **packs** that should appear in the in-app theme marketplace still follow [`themes/guides/CONTRIBUTING.md`](themes/guides/CONTRIBUTING.md) (reviewed CSS packs). That path is separate from stream plugins.

## Branch protection

Maintainers: enable the checks listed in [`.github/BRANCH_PROTECTION.md`](.github/BRANCH_PROTECTION.md).
