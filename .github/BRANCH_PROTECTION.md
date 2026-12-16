# Branch protection (maintainers)

Configure on GitHub → **Settings → Branches → Branch protection rules** for `main`:

1. **Require a pull request before merging**
2. **Require approvals** (at least 1)
3. **Require review from Code Owners** (uses [CODEOWNERS](./CODEOWNERS))
4. **Require status checks** (e.g. Release workflow / CI when present)
5. **Do not allow bypassing the above settings** for admins (recommended)
6. **Require conversation resolution** before merge

## DCO

Ask contributors to use `git commit -s`. Optionally add a [DCO bot](https://github.com/apps/dco) so unsigned commits fail the PR check.

## Why

Oxidesync should not silently absorb third-party stream code. Protection + CODEOWNERS + DCO keep core changes intentional and authorship clear.
