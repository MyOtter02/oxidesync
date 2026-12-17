<h1 align="center">
  <img src="../assets/icon.png" alt="" width="56" style="vertical-align: middle;">&nbsp;
  Oxidesync plugins
</h1>

<p align="center">
  <strong>Valgfrie stream-extensions til katalog-biblioteket.<br>
  Forfattere PR’er en deklarativ <code>plugin.json</code> under <code>plugins/catalog/&lt;id&gt;/</code>.</strong>
</p>

<p align="center"><strong>Guides er kun på engelsk (krævet for plugin-docs).</strong></p>

## Ny udvikler? Start her

Guides er **på engelsk** (krævet):

1. [`guides/CONTRIBUTING.md`](./guides/CONTRIBUTING.md) — fork, tilføj catalog-plugin, PR  
2. [`guides/01-quick-start.md`](./guides/01-quick-start.md) — hele beginner-flowet  

Marketplace læser alle `plugins/catalog/*/plugin.json` (templates springes over). Der er **ingen** separat `community.json`.

Hvis et plugin **skal** have `module/` for at virke, skal du også rette `frontend/lib/plugins/moduleLoaders.ts` (og typings) — se [guides/07-builtin.md](./guides/07-builtin.md).

Se også knapperne i [`README.md`](./README.md).
