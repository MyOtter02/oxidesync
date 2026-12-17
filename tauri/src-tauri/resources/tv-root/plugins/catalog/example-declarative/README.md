# Example declarative plugin (template)

Copy this folder to `plugins/catalog/<your-id>/` inside an Oxidesync fork.

```bash
cp -R plugins/catalog/example-declarative plugins/catalog/my-stream
```

Then:

1. Remove `"template": true` from `plugin.json`  
2. Set `id`, branding URLs, and `resolve.movie` / `resolve.tv`  
3. Run `node scripts/sync-marketplace.mjs`  
4. Open a PR  

Users install from the Extensions marketplace after merge.

Prefer declarative resolve for Marketplace. If you later need a custom `module/`, you must also wire `frontend/lib/plugins/moduleLoaders.ts` (and typings) — see [../../guides/07-builtin.md](../../guides/07-builtin.md).
