#!/usr/bin/env node
// The published artifact must report the version it was published as: `node
// scripts/check-bake.cjs <package>`, run from a project that has the packed tarball installed. The
// tree's own version is a permanent 0.0.0, so CI packs at a synthetic version and compares what
// the installed package reports with its own manifest. Prints one `check-bake: FAIL <reason>` line
// on failure.

const { createRequire } = require("node:module");

const name = process.argv[2];
if (!name) {
  console.error("check-bake: FAIL usage: check-bake.cjs <package>");
  process.exit(1);
}

const projectRequire = createRequire(`${process.cwd()}/`);
const { version } = projectRequire(name);
const expected = projectRequire(`${name}/package.json`).version;
if (version !== expected) {
  console.error(`check-bake: FAIL reported ${version}, installed ${expected}`);
  process.exit(1);
}
console.log(`baked version ${version}`);
