// D1's API over node:sqlite, with the registry's migrations applied, so store tests run the real SQL.
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import type { Db, Statement } from "../store";

const migrations = path.join(import.meta.dirname, "../../migrations");

export function memoryDb(): Db & { sqlite: DatabaseSync } {
  const sqlite = new DatabaseSync(":memory:");
  for (const file of fs.readdirSync(migrations).sort())
    sqlite.exec(fs.readFileSync(path.join(migrations, file), "utf8"));
  const statement = (sql: string, values: SQLInputValue[] = []): Statement & { exec(): unknown } => ({
    bind: (...next: unknown[]) => statement(sql, next as SQLInputValue[]),
    first: async <T>() => (sqlite.prepare(sql).get(...values) as T | undefined) ?? null,
    all: async <T>() => ({ results: sqlite.prepare(sql).all(...values) as T[] }),
    run: async () => sqlite.prepare(sql).run(...values),
    exec: () => sqlite.prepare(sql).run(...values),
  });
  return {
    sqlite,
    prepare: (sql) => statement(sql),
    // D1 runs a batch as one transaction.
    batch: async (statements) => {
      sqlite.exec("BEGIN");
      try {
        const results = statements.map((s) => (s as ReturnType<typeof statement>).exec());
        sqlite.exec("COMMIT");
        return results;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    },
  };
}
