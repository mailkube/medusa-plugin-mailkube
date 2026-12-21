// Fail unless the installed tree really is the floor.
//
//   node scripts/check-floor.mjs <medusa floor> <sdk floor>
//
// Every package of the family recorded by pin-floor.mjs must read the Medusa floor, exactly one
// @medusajs/utils and one @medusajs/framework must exist, and @mailkube/mailkube-node must read the
// SDK floor. Every failure prints one `check-floor: FAIL <reason>` line naming the package and the
// versions found.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const [medusaFloor, sdkFloor] = process.argv.slice(2);
if (!medusaFloor || !sdkFloor) {
  console.error("check-floor: FAIL usage: check-floor.mjs <medusa floor> <sdk floor>");
  process.exit(1);
}

/** Every installed copy of every package, as { name, version, path }, nested copies included. */
function installed(root, found = []) {
  if (!existsSync(root)) {
    return found;
  }
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory() && !entry.isSymbolicLink()) {
      continue;
    }
    const dirs = entry.name.startsWith("@")
      ? readdirSync(join(root, entry.name)).map((name) => join(root, entry.name, name))
      : [join(root, entry.name)];
    for (const dir of dirs) {
      const manifest = join(dir, "package.json");
      if (existsSync(manifest)) {
        const { name, version } = JSON.parse(readFileSync(manifest, "utf8"));
        found.push({ name, version, path: dir });
      }
      installed(join(dir, "node_modules"), found);
    }
  }
  return found;
}

const { family } = JSON.parse(readFileSync(".floor-family.json", "utf8"));
const copies = installed("node_modules");
let failed = false;

/** Print one failure line. */
function fail(reason) {
  console.error(`check-floor: FAIL ${reason}`);
  failed = true;
}

for (const name of family) {
  for (const copy of copies.filter((entry) => entry.name === name)) {
    if (copy.version !== medusaFloor) {
      fail(`${name} is ${copy.version}, not ${medusaFloor} (${copy.path})`);
    }
  }
}
for (const name of ["@medusajs/utils", "@medusajs/framework"]) {
  const found = copies.filter((entry) => entry.name === name);
  if (found.length !== 1) {
    fail(
      `${found.length} copies of ${name}: ${found.map((entry) => `${entry.version} at ${entry.path}`).join(", ")}`,
    );
  }
}
const sdk = copies.filter((entry) => entry.name === "@mailkube/mailkube-node");
if (sdk.length !== 1 || sdk[0].version !== sdkFloor) {
  fail(
    `@mailkube/mailkube-node is ${sdk.map((entry) => entry.version).join(", ") || "missing"}, not ${sdkFloor}`,
  );
}

if (failed) {
  process.exit(1);
}
console.log(
  `check-floor: ok, ${family.length} packages at ${medusaFloor}, one utils, one framework, SDK ${sdkFloor}`,
);
