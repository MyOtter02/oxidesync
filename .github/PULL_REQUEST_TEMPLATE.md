## Summary

<!-- What does this PR change and why? -->

## Type

- [ ] Core app / docs
- [ ] Theme pack (reviewed marketplace)
- [ ] Community **catalog plugin** (`plugins/catalog/<id>/plugin.json`) — declarative only
- [ ] Other

## Plugins

- [ ] Declarative catalog plugin: `plugin.json` has `resolve.movie` + `resolve.tv`, not `"template": true`
- [ ] If this PR adds `plugins/catalog/<id>/module/`: also updates `frontend/lib/plugins/moduleLoaders.ts` (and `plugin-modules.d.ts` if needed)
- [ ] Ran `node scripts/sync-marketplace.mjs` when catalog `plugin.json` changed

## DCO

Commits are signed off (`git commit -s`):

```text
Signed-off-by: Name <email>
```

## Test plan

- [ ] …
