// Where the join finds game files already on the device (lib/game/content/store): in the client, the files on this
// computer that the main process serves under the server's content base, by hash (src/main/content.ts). The join
// reads them there instead of downloading, and has nothing to keep.
import type { ContentStore } from "@/lib/game/content/store";

export function localStore(contentBase: string, get: typeof fetch = fetch): ContentStore {
  return {
    async hashes() {
      const res = await get(`${contentBase}hashes.json`, { cache: "no-store" });
      return new Set(res.ok ? ((await res.json()) as string[]) : []);
    },
    async get(sha256) {
      const res = await get(`${contentBase}by-hash/${sha256}`);
      return res.ok ? new Uint8Array(await res.arrayBuffer()) : undefined;
    },
    put: async () => {},
  };
}
