#!/usr/bin/env node
/**
 * Points a fresh Scratch GUI build in vm/ at the site configuration.
 *
 * The CollaborationStationGUI bundle hardcodes the hosted backend URLs. This
 * script rewrites them to calls into js/api.js (CS.api.url / CS.assets.baseUrl)
 * and makes every vm/*.html page load ../js/config.js and ../js/api.js first.
 *
 * Run it after copying a new GUI build into vm/:
 *   node scripts/patch-vm-endpoints.mjs
 *
 * Safe to run more than once.
 */
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const vmDir = join(dirname(fileURLToPath(import.meta.url)), "..", "vm");

// Hosted endpoint prefixes baked into the GUI build.
const SCRATCH_API = "https://0dhyl8bktg.execute-api.us-east-2.amazonaws.com/scratchBlock/";
const ASSET_HOST = "https://d3pl0tx5n82s71.cloudfront.net/";
const LEGACY_ASSET_HOST = "http://scratch-images.s3-website.us-east-2.amazonaws.com/";

// Path on the scratch service -> route name in js/api.js.
const ROUTES = {
  images: "scratch.images",
  assetID: "scratch.assetId",
  "s3-storage": "scratch.storage",
  "mouse-click": "scratch.mouseClick",
  blockPlacement: "logs.workspace",
  ablyToken: "realtime.token",
};

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const names = `(${Object.keys(ROUTES).map(escape).join("|")})`;
const quoted = new RegExp(`(["'])${escape(SCRATCH_API)}${names}(\\?[^"'\\n]*)?\\1`, "g");
const templated = new RegExp("`" + escape(SCRATCH_API) + names, "g");

function patchScript(source) {
  return source
    .replace(quoted, (_, _q, path, query) =>
      `CS.api.url("${ROUTES[path]}")` + (query ? ` + "${query}"` : ""),
    )
    .replace(templated, (_, path) => '`${CS.api.url("' + ROUTES[path] + '")}')
    .replaceAll(`"${ASSET_HOST}"`, "CS.assets.baseUrl()")
    .replaceAll(LEGACY_ASSET_HOST, "${CS.assets.baseUrl()}");
}

const CONFIG_TAGS = '<script src="../js/config.js"></script><script src="../js/api.js"></script>';

function patchPage(html) {
  if (html.includes("../js/api.js")) return html;
  const anchor = html.search(/<script\b/);
  if (anchor === -1) return html;
  return html.slice(0, anchor) + CONFIG_TAGS + html.slice(anchor);
}

let changed = 0;
const scripts = [
  ...readdirSync(vmDir).filter((f) => f.endsWith(".js")),
  ...readdirSync(join(vmDir, "chunks"))
    .filter((f) => f.endsWith(".js"))
    .map((f) => join("chunks", f)),
];
for (const file of scripts) {
  const path = join(vmDir, file);
  const before = readFileSync(path, "utf8");
  if (!before.includes(SCRATCH_API) && !before.includes(ASSET_HOST)) continue;
  const after = patchScript(before);
  if (after !== before) {
    writeFileSync(path, after);
    changed++;
    console.log(`patched vm/${file.replaceAll("\\", "/")}`);
  }
}
for (const file of readdirSync(vmDir).filter((f) => f.endsWith(".html"))) {
  const path = join(vmDir, file);
  const before = readFileSync(path, "utf8");
  const after = patchPage(before);
  if (after !== before) {
    writeFileSync(path, after);
    changed++;
    console.log(`patched vm/${file}`);
  }
}

const leftovers = scripts.filter((f) => {
  const text = readFileSync(join(vmDir, f), "utf8");
  return text.includes(SCRATCH_API) || text.includes(`"${ASSET_HOST}"`);
});
if (leftovers.length) {
  console.warn("Hardcoded endpoints remain (new pattern?) in:", leftovers.join(", "));
  process.exitCode = 1;
}
console.log(changed ? `Done: ${changed} file(s) patched.` : "Nothing to patch.");
