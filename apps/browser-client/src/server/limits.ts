// The service's own guards, so one visitor can't use it to flood a server or take every link: how many links it holds
// at once, from one address and in all, and how fast one link may send. A game sends about 100 small datagrams a
// second, well inside them. These are the service's limits on its visitors; the game servers see every web player
// come from the service's one address, and keep no limit on it (Frag16 Server: launch.ts).

export type LinkLimits = {
  /** A place for one more link from `address`, with its release, or undefined when it would go over a limit. */
  take(address: string): (() => void) | undefined;
  /** Links held now. */
  readonly size: number;
};

export function createLinkLimits({ total, perAddress }: { total: number; perAddress: number }): LinkLimits {
  const held = new Map<string, number>();
  let size = 0;
  return {
    take(address) {
      const mine = held.get(address) ?? 0;
      if (size >= total || mine >= perAddress) return undefined;
      held.set(address, mine + 1);
      size++;
      let released = false;
      return () => {
        if (released) return;
        released = true;
        size--;
        const left = (held.get(address) ?? 1) - 1;
        if (left > 0) held.set(address, left);
        else held.delete(address);
      };
    },
    get size() {
      return size;
    },
  };
}

/**
 * A token bucket: `rate` a second, up to `burst` saved. take(n) spends n when there are as many, else spends nothing
 * and says no: the datagram is dropped, as the internet drops what a link can't carry.
 */
export function tokenBucket(rate: number, burst: number, now: () => number = performance.now.bind(performance)) {
  let tokens = burst;
  let at = now();
  return {
    take(n = 1): boolean {
      const t = now();
      tokens = Math.min(burst, tokens + ((t - at) / 1000) * rate);
      at = t;
      if (tokens < n) return false;
      tokens -= n;
      return true;
    },
  };
}
