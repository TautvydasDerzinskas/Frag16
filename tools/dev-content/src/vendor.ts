// Downloads the Counter-Strike client build (cs16-client) that the web client runs into .cache/vendor, checked
// against its pins (packages/content client.ts).
import { CS16_FILES, fetchClient } from "@outpost/content/node";
import { VENDOR_DIR } from "./paths.js";

await fetchClient(VENDOR_DIR);
for (const pin of CS16_FILES) console.log(`ok   ${pin.path} ${pin.sha256}`);
