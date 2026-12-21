// Resolve the whole Medusa family at one floor version, for the integration-floor job.
//
//   node scripts/pin-floor.mjs <floor version>
//
// Pinning only @medusajs/medusa leaves a mixed tree: npm hoists newer @medusajs/utils or
// @medusajs/framework beside nested older copies, and Medusa's class checks then compare against
// the wrong copy. So this reads the committed lockfile, takes every @medusajs package whose
// version equals the lockfile's @medusajs/medusa (the monorepo's family; `ui`, `icons` and the
// other separately versioned packages stay out), writes an `overrides` entry at the floor for each,
// (beside the overrides the manifest already has), sets the direct dependencies to the floor, records the family in .floor-family.json and removes
// the lockfile, so `npm install` resolves fresh. A package the floor release does not have is
// unused by the floor tree, so its override is inert.
import { readFileSync, rmSync, writeFileSync } from "node:fs";

const floor = process.argv[2];
if (!floor) {
  console.error("pin-floor: FAIL usage: pin-floor.mjs <floor version>");
  process.exit(1);
}

const lock = JSON.parse(readFileSync("package-lock.json", "utf8"));
const medusa = lock.packages["node_modules/@medusajs/medusa"]?.version;
if (!medusa) {
  console.error("pin-floor: FAIL @medusajs/medusa is not in package-lock.json");
  process.exit(1);
}

const family = new Set();
for (const [path, entry] of Object.entries(lock.packages)) {
  const name = /node_modules\/(@medusajs\/[^/]+)$/.exec(path)?.[1];
  if (name && entry.version === medusa) {
    family.add(name);
  }
}

const manifest = JSON.parse(readFileSync("package.json", "utf8"));
manifest.overrides = {
  ...manifest.overrides,
  ...Object.fromEntries([...family].sort().map((name) => [name, floor])),
};
for (const section of ["dependencies", "devDependencies"]) {
  for (const name of Object.keys(manifest[section] ?? {})) {
    if (family.has(name)) {
      manifest[section][name] = floor;
    }
  }
}

writeFileSync("package.json", `${JSON.stringify(manifest, null, 2)}\n`);
writeFileSync(
  ".floor-family.json",
  `${JSON.stringify({ lockfileVersion: medusa, floor, family: [...family].sort() }, null, 2)}\n`,
);
rmSync("package-lock.json");
console.log(`pin-floor: ${family.size} packages of the ${medusa} family pinned to ${floor}`);
