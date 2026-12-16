**Guides & submissions: English only.**

# Example declarative plugin

Copy this folder to start a new provider:

```bash
cp -R plugins/catalog/example-declarative plugins/catalog/my-stream
```

Replace `icon.svg` (square logo) and `header.svg` (wide header background), then follow
[Quick start](../../guides/01-quick-start.md).

## Capabilities checklist

In `plugin.json`, keep **only** the surfaces you support:

| Capability | Include when… |
|------------|----------------|
| `play` | Solo Play works with your embeds |
| `tv-proxy` | Play on TV works via the core TV proxy |
| `party-share` | Watch-room catalog / share works |
| `series-next` | Stable season/episode URL form for soft next |

Play-only example: `"capabilities": ["play"]`.

Omit `tv-proxy` / `party-share` if you do not use those features.

**Do not** add this stub to `registry.json`.
