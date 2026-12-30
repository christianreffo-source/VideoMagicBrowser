// VideoMagic: ships the license texts with the published site. The page is
// public/crediti/index.html; this plugin adds the texts that must follow the
// installed versions, so they cannot go stale.
import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** Name, version, license and license text of every non-development package. */
export function thirdPartyNotices(root) {
  const lock = JSON.parse(readFileSync(join(root, "package-lock.json"), "utf8"));
  const seen = new Set();
  const sections = [];
  for (const [path, entry] of Object.entries(lock.packages)) {
    if (!path || entry.dev) continue;
    const name = path.split("node_modules/").at(-1);
    const id = `${name}@${entry.version}`;
    if (seen.has(id)) continue;
    let manifest;
    let files;
    try {
      manifest = JSON.parse(readFileSync(join(root, path, "package.json"), "utf8"));
      files = readdirSync(join(root, path));
    } catch {
      continue; // Optional package for another platform: not installed, not shipped.
    }
    seen.add(id);
    const repository = manifest.repository?.url ?? manifest.repository ?? manifest.homepage ?? "";
    const author = manifest.author?.name ?? manifest.author ?? "";
    const texts = files.filter((file) => /^(licen[cs]e|copying|notice)/i.test(file))
      .map((file) => readFileSync(join(root, path, file), "utf8").trim());
    sections.push([
      `${id} — ${entry.license ?? manifest.license ?? "see source"}`,
      author && `Author: ${author}`,
      repository && `Source: ${String(repository).replace(/^git\+/, "")}`,
      "",
      texts.join("\n\n") || "The package includes no license file; the license above is the one it declares.",
    ].filter((line) => line !== "" || texts).join("\n"));
  }
  return sections.sort().join(`\n\n${"=".repeat(78)}\n\n`);
}

export function videomagicLicenses() {
  let config;
  return {
    name: "videomagic-licenses",
    apply: "build",
    configResolved(resolved) { config = resolved; },
    closeBundle() {
      const out = join(config.root, config.build.outDir, "crediti");
      mkdirSync(out, { recursive: true });
      copyFileSync(join(config.root, "LICENSE"), join(out, "timeline-studio-MIT.txt"));
      copyFileSync(join(config.root, "src/videomagic/LICENSE"), join(out, "videomagic-MIT.txt"));
      copyFileSync(join(config.root, "MODEL_LICENSES.md"), join(out, "modelli-e-risorse.txt"));
      writeFileSync(join(out, "librerie.txt"), thirdPartyNotices(config.root));
    },
  };
}
