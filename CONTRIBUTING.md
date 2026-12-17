# Contributing to Oxidesync (core)

Thank you for helping with the **core app** (catalog UI, TV proxy host, themes shell, docs).

## Want to make a stream plugin? (new developers)

1. **Catalog PR walkthrough:**  
   [`plugins/guides/CONTRIBUTING.md`](plugins/guides/CONTRIBUTING.md)  
2. **Full beginner guide:**  
   [`plugins/guides/01-quick-start.md`](plugins/guides/01-quick-start.md)  
3. Add **`plugins/catalog/<id>/plugin.json`** (declarative only) and open a PR  

Marketplace is built from every non-template `plugins/catalog/*/plugin.json`. There is no separate `community.json` link file.

**Prefer** declarative `plugins/catalog/<id>/plugin.json` PRs.  
If a plugin **needs** a custom `module/` to work, the same change **must** update `frontend/lib/plugins/moduleLoaders.ts` (and `plugin-modules.d.ts` when required) — otherwise the module never loads. See [`plugins/guides/07-builtin.md`](plugins/guides/07-builtin.md).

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
