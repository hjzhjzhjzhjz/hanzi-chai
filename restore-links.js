const fs = require("node:fs");
const path = require("node:path");

const root = __dirname;
const manifest = path.join(root, "links.json");

if (!fs.existsSync(manifest)) {
  console.log("No link manifest found; nothing to restore.");
  process.exit(0);
}

const links = JSON.parse(fs.readFileSync(manifest, "utf8"));
let created = 0;
let skipped = 0;
let failed = 0;

function exists(p) {
  try {
    fs.lstatSync(p);
    return true;
  } catch {
    return false;
  }
}

for (const item of links) {
  const linkPath = path.join(root, item.p);
  if (exists(linkPath)) {
    skipped++;
    continue;
  }
  const target = path.resolve(path.dirname(linkPath), item.t);
  try {
    fs.mkdirSync(path.dirname(linkPath), { recursive: true });
    fs.symlinkSync(target, linkPath, "junction");
    created++;
  } catch (err) {
    failed++;
    if (failed <= 5) console.error("Failed:", item.p, err.message);
  }
}

console.log("Dependency links: " + created + " created, " + skipped + " already present, " + failed + " failed.");
if (failed > 0) process.exitCode = 1;
