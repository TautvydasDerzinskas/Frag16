import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    // Some tests draw maps, bundle scripts or compile styles: a second or two alone, but past Vitest's default 5 s
    // when the machine is busy.
    testTimeout: 30_000,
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
