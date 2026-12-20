import { defineConfig } from "tsup";

/**
 * CommonJS build, one entry.
 *
 * Medusa resolves a provider with `require.resolve` from the project directory and loads the
 * result with `import()` (`@medusajs/modules-sdk`, `loaders/module-provider-loader.js`), so the
 * `require` condition is the one that runs; Medusa's own providers ship CommonJS only.
 *
 * The entry map names the output: a one-element `entry` array would write `dist/index.cjs`, not
 * the path `package.json`'s `exports`, `scripts/check-package.mjs` and the probes read. With
 * `"type": "module"` in `package.json`, the CommonJS output is `.cjs` and its declarations `.d.cts`.
 */
export default defineConfig({
  entry: { "providers/mailkube/index": "src/providers/mailkube/index.ts" },
  format: ["cjs"],
  target: "es2022",
  dts: true,
  sourcemap: true,
  clean: true,
  // `dependencies` and `peerDependencies` stay external (tsup's default), so the SDK and Medusa's
  // framework resolve from the project's own install; nothing of them is bundled in.
  splitting: false,
  treeshake: true,
});
