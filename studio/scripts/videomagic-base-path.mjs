// VideoMagic: lets Timeline Studio run from a sub-path such as
// https://<owner>.github.io/VideoMagicBrowser/ (GitHub Pages project sites).
//
// Upstream code refers to its static files with root-absolute URLs
// ("/assets/...", "/vendor/...", "/model-cache-sw.js"). Instead of editing
// those ~150 call sites, this plugin rewrites them in the finished build only:
// any quoted, url(...) or attribute reference that starts with "/" followed by
// a top-level entry of public/ gets the base path prepended. Vite's own chunk
// URLs are already prefixed through `base`, so they never match again.
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { extname, join } from "node:path";

const TEXT_EXTENSIONS = new Set([
  ".html", ".js", ".mjs", ".css", ".json", ".webmanifest", ".txt", ".md", ".xml", ".svg",
]);

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out);
    else out.push(path);
  }
  return out;
}

export function rewriteRootPaths(text, base, names) {
  const alternatives = names.map(escapeRegExp).join("|");
  // Preceded by a quote, backtick, "(" or "=" so plain prose is left alone;
  // followed by "/", a quote, "?" or "#" so "/assetsX" does not match.
  const pattern = new RegExp(
    `(["'\`(=])/(${alternatives})(?=[/"'\`?#)\\s])`,
    "g",
  );
  return text.replace(pattern, (_, lead, name) => `${lead}${base}${name}`);
}

export function videomagicBasePath({ publicDir = "public" } = {}) {
  let base = "/";
  let outDir = "dist";
  return {
    name: "videomagic-base-path",
    apply: "build",
    configResolved(config) {
      base = config.base;
      outDir = config.build.outDir;
      publicDir = config.publicDir || publicDir;
    },
    closeBundle() {
      if (!base || base === "/") return;
      const names = readdirSync(publicDir).filter((name) => !name.startsWith("."));
      let changedFiles = 0;
      for (const file of walk(outDir)) {
        if (!TEXT_EXTENSIONS.has(extname(file))) continue;
        const before = readFileSync(file, "utf8");
        const after = rewriteRootPaths(before, base, names);
        if (after !== before) {
          writeFileSync(file, after);
          changedFiles += 1;
        }
      }
      console.log(`[videomagic-base-path] base ${base}: rewrote root paths in ${changedFiles} files`);
    },
  };
}
