#!/usr/bin/env node
// Check a packed tarball before it can be published: `node scripts/check-package.mjs <pkg.tgz>`.
//
// One copy for CI's `package` job and the local gates. Every failure prints one
// `check-package: FAIL <reason>` line and exits 1.
//
//   - repository.url matches the GitHub repository exactly: trusted publishing compares the
//     provenance's repository with it, and a mismatch fails the OIDC publish after the tag exists
//   - the Medusa peer is declared with a 2.x range, optional (peerDependenciesMeta)
//   - the keywords medusajs.com/integrations reads are present
//   - `.` and `./providers/*` are exported and every `exports` target exists in the tarball
//   - the tarball holds only dist/, LICENSE, NOTICE, README.md and package.json

import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const EXPECTED_URL = "git+https://github.com/mailkube/medusa-plugin-mailkube.git";
const PEER = "@medusajs/framework";
const KEYWORDS = [
  "medusa-v2",
  "medusa-plugin",
  "medusa-plugin-integration",
  "medusa-plugin-notification",
];
const WHITELIST = /^package\/(dist\/.+|LICENSE|NOTICE|README\.md|package\.json)$/;

// Print one failure line and stop.
function fail(reason) {
  console.error(`check-package: FAIL ${reason}`);
  process.exit(1);
}

// Every file path an `exports` value points at, however deeply it is nested.
function targets(value) {
  if (typeof value === "string") return [value];
  if (value && typeof value === "object") return Object.values(value).flatMap(targets);
  return [];
}

const tarball = process.argv[2];
if (!tarball) fail("usage: check-package.mjs <pkg.tgz>");

const listing = execFileSync("/usr/bin/tar", ["-tzf", tarball], { encoding: "utf8" })
  .split("\n")
  .filter(Boolean);
const outside = listing.filter((entry) => !entry.endsWith("/") && !WHITELIST.test(entry));
if (outside.length > 0) fail(`tarball file outside the whitelist: ${outside.join(", ")}`);

const dir = mkdtempSync(join(tmpdir(), "check-package-"));
let manifest;
try {
  execFileSync("/usr/bin/tar", ["-xzf", tarball, "-C", dir, "package/package.json"]);
  manifest = JSON.parse(readFileSync(join(dir, "package", "package.json"), "utf8"));
} finally {
  rmSync(dir, { recursive: true, force: true });
}

if (manifest.repository?.url !== EXPECTED_URL) {
  fail(`repository.url is ${manifest.repository?.url}, expected ${EXPECTED_URL}`);
}
const peer = manifest.peerDependencies?.[PEER];
if (!/^\^2\./.test(peer ?? "")) fail(`peer ${PEER} is ${peer}, expected a ^2.x range`);
if (manifest.peerDependenciesMeta?.[PEER]?.optional !== true) fail(`peer ${PEER} is not optional`);
for (const keyword of KEYWORDS) {
  if (!(manifest.keywords ?? []).includes(keyword)) fail(`keyword ${keyword} is missing`);
}
for (const key of [".", "./providers/*", "./package.json"]) {
  if (!manifest.exports?.[key]) fail(`exports["${key}"] is missing`);
}
for (const target of targets(manifest.exports)) {
  if (!listing.includes(`package/${target.replace(/^\.\//, "")}`)) {
    fail(`exports target ${target} is not in the tarball`);
  }
}
console.log(`check-package: ok (${listing.length} files, peer ${peer})`);
