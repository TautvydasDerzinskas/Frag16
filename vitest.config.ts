import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    include: [
      "apps/*/src/**/*.test.ts",
      "packages/*/src/**/*.test.ts",
      "tools/*/src/**/*.test.ts",
      "apps/web/lib/**/*.test.ts",
      "apps/web/components/**/*.test.ts",
      "apps/play/scripts/**/*.test.ts",
      "apps/browser-client/scripts/**/*.test.ts",
      "scripts/**/*.test.ts",
    ],
  },
});
