import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

const here = dirname(fileURLToPath(import.meta.url));

// The monorepo keeps one .env at its root; variables already set in the environment win.
const rootEnv = join(here, "../../.env");
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

const config: NextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  // Workspace packages ship TypeScript source.
  transpilePackages: ["@outpost/protocol", "@outpost/db"],
  // Native or connection-holding modules stay in node_modules instead of the server bundle.
  serverExternalPackages: ["@node-rs/argon2", "pg", "ioredis"],
  turbopack: { root: join(here, "../..") },
  experimental: { turbopackFileSystemCacheForDev: false },
};

export default config;
