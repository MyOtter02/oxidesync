/**
 * Shared OxideSolo TV entry: Add device + IP keypad.
 * Light opens Mac /tv/home; default/full opens packaged solo/index.html.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const FRAG = join(__dirname, "device-launcher.frag.html");

const IP_PREFIX = "192.168.1.";
const HOSTED_HOME_PATH = "/tv/home";

/**
 * @param {{ proxyPort?: number, packagedHome?: boolean }} [opts]
 */
export function buildDeviceLauncherHtml(opts = {}) {
  const proxyPort = Number(opts.proxyPort) || 3005;
  const packagedHome = Boolean(opts.packagedHome);
  let html = readFileSync(FRAG, "utf8");
  html = html
    .replaceAll("__PORT__", String(proxyPort))
    .replaceAll("__IP_PREFIX_JSON__", JSON.stringify(IP_PREFIX))
    .replaceAll("__HOME_SUFFIX_EXPR__", JSON.stringify(HOSTED_HOME_PATH))
    .replaceAll("__PACKAGED__", packagedHome ? "true" : "false");
  return html;
}
