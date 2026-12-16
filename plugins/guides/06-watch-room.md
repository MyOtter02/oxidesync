**Guides & submissions: English only.**

# Watch room / party (surface: `party-share`)

The watch room (sync party) is **core**. Without a plugin the host can still use:

- YouTube
- HLS / direct video URL
- File upload (if enabled)

Your plugin adds **catalog → stream** and related paste/parse. Check `"party-share"` **only** if you support it; otherwise omit the capability.

## What `party-share` unlocks

| UI | Without plugin | With `party-share` |
|----|----------------|--------------------|
| Catalog choice in party | hidden | shown → browse TMDB → `resolvePlay` |
| Share party from a title | hidden | creates a room with your embed |
| Paste of provider/TMDB codes | ignored (falls through to normal resolve) | `parseInput` / templates (active plugin only) |

The app **does not market** plugins in the watch room. Missing capability = feature hidden, no “enable plugin” copy.

## Flow: Catalog in party

```text
Host chooses Catalog
        │
        ▼
canUsePartyShareSurface()
        │
        ▼
Solo catalog (same browse as library)
        │
        ▼
Add to queue / start → plugin.resolvePlay(...)
        │
        ▼
setVideoUrl(..., isEmbed=true)
        │
        ▼
Player: builtin player if the plugin owns the URL,
        otherwise GenericEmbedPlayer / YouTube / …
```

## Flow: Paste

1. YouTube is always recognized (core).
2. Otherwise, only if `party-share` is active: `tryParseActiveStreamInput(input)`.
3. Otherwise: normal `resolveVideoLink` (yt-dlp etc.).

Provider-specific parsing (TMDB codes, embed URLs) must live in the plugin’s `parseInput` (builtin) or follow templates (declarative via resolve when starting from catalog).

## `series-next`

Optional capability. Soft next-episode in party when the URL shape can be parsed. Declarative plugins get limited support; document in the PR if you depend on it.

## Checklist

- [ ] `"party-share"` in `capabilities`
- [ ] Catalog → Add to queue works with your embed
- [ ] Party without your plugin: YouTube/file unchanged
- [ ] No hardcoded provider names in core UI (keep them in the plugin)
