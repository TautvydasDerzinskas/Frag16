// A window's UDP links to game servers (udp.ts), by number. The game page opens one per join, to a server the player
// got ready to join (host.ts prepare) and no other address, so the page can't aim datagrams anywhere it likes. Each
// datagram that comes back goes to the page with its link's number.
import { type GameLink, openLink } from "./udp";
import { formatAddress, type ServerAddress } from "./link";

/** Links one window may hold at once: a join holds one, and a page that reloads may briefly hold its last too. */
export const MAX_LINKS = 4;

export type LinkEvents = {
  datagram(id: number, datagram: Uint8Array): void;
  /** A link that failed after it opened. It's gone. */
  closed(id: number, reason: string): void;
};

export function createLinks(events: LinkEvents, open: typeof openLink = openLink) {
  const links = new Map<number, GameLink>();
  /** The addresses (ip:port) the player got ready to join while the app runs: the only ones a link may go to. */
  const allowed = new Set<string>();
  let next = 1;

  return {
    /** Lets links go to `address` (an IPv4 address), once a join has prepared it. */
    allow(address: ServerAddress): void {
      allowed.add(formatAddress(address));
    },
    async open(address: ServerAddress): Promise<number> {
      if (!allowed.has(formatAddress(address))) throw Error("Get the server ready before joining it.");
      if (links.size >= MAX_LINKS) throw Error("Too many links to game servers are open.");
      const id = next++;
      const link = await open(address.host, address.port, {
        onDatagram: (datagram) => events.datagram(id, datagram),
        onClose: (reason) => {
          if (links.delete(id)) events.closed(id, reason);
        },
      });
      links.set(id, link);
      return id;
    },
    send(id: number, datagram: Uint8Array): void {
      links.get(id)?.send(datagram);
    },
    close(id: number): void {
      links.get(id)?.close();
      links.delete(id);
    },
    /** Closes every link: the window left its page. */
    closeAll(): void {
      for (const link of links.values()) link.close();
      links.clear();
    },
    get size(): number {
      return links.size;
    },
  };
}

export type Links = ReturnType<typeof createLinks>;
