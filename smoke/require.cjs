// CommonJS entry of the smoke check.
//
//   node smoke/require.cjs
//
// Medusa loads a provider through `require.resolve` and `import()`, so the CommonJS entry is the
// one a Medusa project runs. It resolves through the exports map and must yield the same public
// surface as the ESM entry. The shared checks are ESM, so they arrive through a dynamic `import()`.

const pkg = require("medusa-plugin-mailkube");
const manifest = require("medusa-plugin-mailkube/package.json");

import("./checks.mjs")
  .then(({ runChecks }) => runChecks(pkg, manifest.version))
  .then((summary) => {
    console.log(`require(): ${summary}`);
  })
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
