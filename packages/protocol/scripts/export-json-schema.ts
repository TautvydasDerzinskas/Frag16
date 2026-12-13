/**
 * Writes the host contract as JSON Schema (draft 2020-12) so Frag16 Server, which is plain JavaScript,
 * can validate what it sends against the same rules the gateway enforces.
 *   npm run schema -w @frag16/protocol
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { HostMessage, RoundReport, ServerRegistration } from "../src/index";

const out = join(dirname(fileURLToPath(import.meta.url)), "../json-schema");
mkdirSync(out, { recursive: true });
const schemas = { "server-registration": ServerRegistration, "host-message": HostMessage, "round-report": RoundReport };
for (const [name, schema] of Object.entries(schemas)) {
  const json = z.toJSONSchema(schema, { io: "input", unrepresentable: "any" });
  writeFileSync(
    join(out, `${name}.json`),
    `${JSON.stringify({ $id: `https://frag16.invalid/schema/${name}.json`, ...json }, null, 2)}\n`,
  );
  console.log(`wrote json-schema/${name}.json`);
}
