import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { createDb, createPool } from "./client";
import { loadRootEnv } from "./env";

loadRootEnv();
const pool = createPool();
try {
  await migrate(createDb(pool), { migrationsFolder: join(dirname(fileURLToPath(import.meta.url)), "../drizzle") });
  console.log("migrations applied");
} finally {
  await pool.end();
}
