// The smoke checks, shared by the ESM and CommonJS entry points.
//
// These run against the PACKED TARBALL installed into a scratch project, not against `src/`, so
// they exercise exactly what a Medusa project installs: the exports map and the built output.
//
//   - `version`  the build baked in the version instead of reading package.json at runtime
//   - `resolve`  Medusa's `resolveFromProject` finds the provider path through the exports map

import { createRequire } from "node:module";

/**
 * Throw unless the condition holds.
 * @param {unknown} condition - What must be true.
 * @param {string} message - What went wrong if it is not.
 */
export function assert(condition, message) {
  if (!condition) {
    throw new Error(`smoke check failed: ${message}`);
  }
}

/**
 * Resolve the provider path the way Medusa does: `require.resolve` from the project directory.
 * @returns {string} The resolved file.
 */
function resolveProvider() {
  const projectRequire = createRequire(`${process.cwd()}/`);
  return projectRequire.resolve("medusa-plugin-mailkube/providers/mailkube", {
    paths: [process.cwd()],
  });
}

/**
 * Run every check against an installed copy of the package.
 * @param {Record<string, any>} pkg - The module namespace of the installed package.
 * @param {string} expectedVersion - The version the installed package.json declares.
 * @returns {Promise<string>} A one-line summary, for the CI log.
 */
export function runChecks(pkg, expectedVersion) {
  assert(
    pkg.version === expectedVersion,
    `reported version ${pkg.version} is not the installed version ${expectedVersion}`,
  );
  const resolved = resolveProvider();
  assert(
    resolved.endsWith("dist/providers/mailkube/index.cjs"),
    `provider resolved to ${resolved}`,
  );
  return Promise.resolve(`medusa-plugin-mailkube ${pkg.version}: all smoke checks passed`);
}
