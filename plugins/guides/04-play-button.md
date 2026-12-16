**Guides & submissions: English only.**

# Play button (surface: `play`)

## What core does

- Shows catalog, posters, details, bookmarks, continue watching (metadata).
- **Hides** Play until an active plugin has capability `play`.
- On Play, the host calls `resolveActivePlay(title)` → your plugin’s `resolvePlay` (builtin) or template resolve (declarative).

## What your plugin does

Given a title:

```text
{ media: "movie" | "tv", id: <tmdbId>, season?, episode? }
```

return a playable source:

```text
{ kind: "embed" | "hls" | "url", url: "https://...", providerId: "<your-id>" }
```

Declaratively this happens automatically from `resolve.movie` / `resolve.tv`.

## Flow

```text
User presses Play
        │
        ▼
canUsePlaySurface() ? ──no──► no button (library mode)
        │ yes
        ▼
resolvePlay / template
        │
        ▼
/solo/watch → iframe (GenericEmbedPlayer) or builtin player
```

## Checklist for Play

- [ ] `"play"` in `capabilities`
- [ ] Valid HTTPS `resolve.movie` / `resolve.tv`
- [ ] Embed allows iframe from localhost / Tauri webview (many sites block this; test!)
- [ ] Movie and at least one TV episode tested manually

## Tip

If the embed only works with special headers or postMessage, declarative mode is not enough → [builtin](./07-builtin.md).
