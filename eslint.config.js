import js from "@eslint/js";
import jsdoc from "eslint-plugin-jsdoc";
import sonarjs from "eslint-plugin-sonarjs";
import tseslint from "typescript-eslint";

export default tseslint.config(
  // commitlint.config.cjs is a CommonJS tool config shared across every mailkube repository (not
  // part of the ESM source).
  // `smoke/` runs against the PACKED TARBALL, so it resolves "medusa-plugin-mailkube" (not
  // `../src`), is outside the TS program, and would fail type-aware linting rather than be linted
  // by it. `test/integration/` is a Medusa project with its own tooling and Jest specs, run by
  // Medusa's test runner inside a real Medusa application; its `node_modules`, `.medusa` and
  // runtime files stay out too.
  {
    ignores: [
      "dist/**",
      "coverage/**",
      "node_modules/**",
      "commitlint.config.cjs",
      "smoke/**",
      "test/integration/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked, // strict typing (#6) + SOLID smells (#5)
  sonarjs.configs.recommended, // SOLID / KISS smells (#3/#5)
  jsdoc.configs["flat/recommended-typescript"], // docs (#4)
  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      complexity: ["error", 10], // KISS (#3)
      "jsdoc/require-jsdoc": [
        "error",
        {
          publicOnly: true,
          require: {
            FunctionDeclaration: true,
            MethodDefinition: true,
            ClassDeclaration: true,
          },
        },
      ],
    },
  },
  {
    // Config + build scripts are not part of the TS program: no type-aware linting.
    files: ["**/*.{js,cjs,mjs}"],
    extends: [tseslint.configs.disableTypeChecked],
  },
  {
    // The repository's own Node scripts (check-package, check-bake, generate-version): plain
    // scripts run by `node` in CI and the gates, so Node's globals are declared by hand.
    files: ["scripts/**/*.{js,cjs,mjs}"],
    languageOptions: {
      globals: { console: "readonly", process: "readonly", require: "readonly" },
    },
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
  {
    // Tests relax docs + complexity: a test's name is its documentation, and table-driven cases
    // are repetitive by nature.
    files: ["test/**", "**/*.test.ts"],
    rules: {
      "jsdoc/require-jsdoc": "off",
      complexity: "off",
      "sonarjs/no-duplicate-string": "off",
      // Test fixtures need realistic-looking fake secrets.
      "sonarjs/hardcoded-secret-signatures": "off",
      // The tests point the SDK at a mock API on `http://127.0.0.1`, which the SDK accepts.
      "sonarjs/no-clear-text-protocols": "off",
    },
  },
);
