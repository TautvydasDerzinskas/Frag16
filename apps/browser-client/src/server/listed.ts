// The servers players may join through the service: those frag16.com lists now, which frag16.com checks answer from the
// internet. The list is fetched as Frag16's game client fetches it (apps/client servers.ts), at most every 30 seconds,
// so a busy service asks frag16.com no more than one player would.
import type { ListedServer } from "@frag16/protocol";
import { createServerList } from "../../../client/src/main/servers.ts";
import { formatServerAddress, parseServerAddress, type ServerAddress } from "../contract";
import { publicIPv4 } from "./address";

type Fetch = Parameters<typeof createServerList>[0]["fetch"];

export type Listed = {
  /** The listed server at `address`, from the list fetched in the last 30 seconds; undefined when it isn't listed. */
  find(address: ServerAddress): Promise<ListedServer | undefined>;
};

export function createListed({
  url,
  fetch,
  allowPrivate = false,
  now,
}: {
  url: string;
  fetch: Fetch;
  /** Development: a list of servers on this machine or network. */
  allowPrivate?: boolean;
  now?: () => number;
}): Listed {
  const list = createServerList({ url, fetch, ...(now ? { now } : {}) });
  return {
    async find(address) {
      if (!allowPrivate && !publicIPv4(address.host)) return undefined;
      const text = formatServerAddress(address);
      const { servers } = await list.get();
      const server = servers.find((s) => s.address === text);
      // The list's address is the one the link goes to: it must be the same IPv4 address and port.
      const listed = server && parseServerAddress(server.address);
      return listed && listed.host === address.host && listed.port === address.port ? server : undefined;
    },
  };
}
