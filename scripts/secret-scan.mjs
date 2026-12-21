import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";

const SKIP = new Set(["node_modules", "dist", "dist-server", "dist-electron", ".git", "coverage", "release"]);
const PATTERNS = [
  /BEGIN (RSA |OPENSSH |EC )?PRIVATE KEY/,
  /sk-[A-Za-z0-9]{20,}/,
  /xox[baprs]-[A-Za-z0-9-]{10,}/,
  /ghp_[A-Za-z0-9]{20,}/,
  /AKIA[0-9A-Z]{16}/,
];

const hits = [];

async function walk(dir) {
  for (const entry of await readdir(dir)) {
    if (SKIP.has(entry)) continue;
    const full = path.join(dir, entry);
    const info = await stat(full);
    if (info.isDirectory()) {
      await walk(full);
      continue;
    }
    if (info.size > 1_000_000) continue;
    const text = await readFile(full, "utf8").catch(() => "");
    for (const pattern of PATTERNS) {
      if (pattern.test(text)) hits.push(`${full}: ${pattern}`);
    }
  }
}

await walk(process.cwd());
if (hits.length) {
  console.error("Secret scan found possible secrets:");
  for (const hit of hits) console.error(`- ${hit}`);
  process.exit(1);
}
console.log("Secret scan found no credential patterns.");
