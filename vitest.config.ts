import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // test/integration/app holds its own Jest specs, run by Medusa's test runner inside a real
    // Medusa application, never by vitest.
    exclude: [...configDefaults.exclude, "test/integration/**"],
    coverage: {
      provider: "v8",
      reporter: ["text", "lcov"],
      include: ["src/**/*.ts"],
      // Line and branch are gated together; vitest's v8 provider measures both natively (#1).
      thresholds: {
        lines: 90,
        branches: 90,
        functions: 90,
        statements: 90,
      },
    },
  },
});
