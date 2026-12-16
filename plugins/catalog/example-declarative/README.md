**Guides: English only.**

# Example declarative plugin

Copy this folder into **your own repository** (not into Oxidesync):

```bash
cp -R plugins/catalog/example-declarative ~/src/my-oxidesync-plugin
cd ~/src/my-oxidesync-plugin
# git init && push to github.com/you/my-oxidesync-plugin
```

Replace `icon.svg` / `header.svg`, point `plugin.json` icon/headerBg at raw HTTPS URLs, then follow
[Quick start](../../guides/01-quick-start.md).

Users install from the Extensions marketplace after a link is added to `community.json`.

## Capabilities checklist

In `plugin.json`, keep **only** the surfaces you support:

| Capability | Include when… |
|------------|----------------|
| `play` | Solo Play works with your embeds |
| `tv-proxy` | Play on TV works via the core TV proxy |
| `party-share` | Watch-room catalog / share works |
| `series-next` | Stable season/episode URL form for soft next |

Play-only example: `"capabilities": ["play"]`.

**Do not** open a PR that merges your stream plugin into Oxidesync. Optional: add a **link only** to [`../../community.json`](../../community.json).
