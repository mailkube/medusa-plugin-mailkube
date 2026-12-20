// ESM entry of the smoke check.
//
//   node smoke/run.mjs
//
// Run it from a scratch project that has the packed tarball installed, so
// "medusa-plugin-mailkube" is a BARE SPECIFIER resolved through the exports map.

import { runChecks } from "./checks.mjs";

import * as pkg from "medusa-plugin-mailkube";
import manifest from "medusa-plugin-mailkube/package.json" with { type: "json" };

console.log(await runChecks(pkg, manifest.version));
