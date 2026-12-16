// Waiting out a full server: looks at the player count while there's no free slot, and tries to join again once one
// frees, waiting longer after each try the server turns down. The clock, the sleep and chance come in from outside, so
// it is tested without a server, timers or the engine.

/**
 * One look at the server's player count, as the play page reads it from Frag16 Server's server.json. Bots count as
 * players, but YaPB always keeps one slot free for a person (yb_autovacate), so a full count is full of people.
 */
export type SlotCount = {
  players: number;
  slots: number;
  /** The map it's on, where the page can tell: a try on a new map gets that map's files first. */
  map?: string;
  /** The next map and its deadline, when Frag16 Server manages the rotation. */
  next?: string;
  until?: number;
};

/** How one try to join ended: in the server, or turned down again for a reason that passes (no slot, too busy). */
export type TryResult = "joined" | "refused";

export type WaitPolicy = {
  /** Between looks at the player count. Frag16 Server refreshes it every 2 s, without asking the game server more. */
  lookMs: number;
  /** The pause after the first refused try; each refusal after it waits `factor` times longer, up to `maxMs`. */
  firstMs: number;
  factor: number;
  maxMs: number;
  /** Each pause moves up to this share either way, so players waiting together don't all knock at once. */
  jitter: number;
};

export const WAIT_POLICY: WaitPolicy = { lookMs: 4_000, firstMs: 5_000, factor: 1.5, maxMs: 30_000, jitter: 0.2 };

/** The pause before the next try after `refusals` tries in a row were turned down: 5 s, 7.5 s, 11 s… up to 30 s. */
export function backoff(
  refusals: number,
  policy: WaitPolicy = WAIT_POLICY,
  random: () => number = Math.random,
): number {
  const base = Math.min(policy.maxMs, policy.firstMs * policy.factor ** Math.max(0, refusals - 1));
  return Math.round(base * (1 + policy.jitter * (2 * random() - 1)));
}

export type WaitStatus = {
  /** When the wait began, for the time waited. */
  since: number;
  /** Tries to join so far, counting the one that found the server full. */
  attempts: number;
  /** The last look at the player count; null before the first, when the page can't look, or when a look failed. */
  count: SlotCount | null;
  /** A try is under way. */
  trying: boolean;
  /** The next try comes no sooner than this. */
  nextTryAt: number;
};

export type Step = { kind: "try" } | { kind: "wait"; ms: number };

/**
 * What to do at `now`: try to join, or wait and look again. `counted` says whether the page can look at the player
 * count at all; a try then waits for a free slot as well as for its backoff, and an unknown count lets the backoff
 * alone decide.
 */
export function nextStep(
  { count, nextTryAt }: Pick<WaitStatus, "count" | "nextTryAt">,
  now: number,
  counted: boolean,
  policy: WaitPolicy = WAIT_POLICY,
): Step {
  const free = count === null || count.players < count.slots;
  if (free && now >= nextTryAt) return { kind: "try" };
  const untilTry = Math.max(0, nextTryAt - now);
  if (!counted) return { kind: "wait", ms: untilTry };
  return { kind: "wait", ms: free ? Math.min(policy.lookMs, untilTry) : policy.lookMs };
}

export type WaitOptions = {
  /** Reads the player count, where the page can. A null or a throw means it couldn't tell this time. */
  look?: (signal: AbortSignal) => Promise<SlotCount | null>;
  /**
   * One try to join, given the last look at the count (null without one). Throws for a refusal that won't pass (a
   * password, a ban) or anything else that ends the join.
   */
  tryJoin: (signal: AbortSignal, count: SlotCount | null) => Promise<TryResult>;
  /** Tries made before the wait began, counted in its attempts: 1 for the join that found the server full. */
  tried?: number;
  /**
   * Of those, how many in a row were turned down just now, which holds the first try back for their backoff. 0 when
   * the player starts the wait themselves, some time after the refusal: it then tries as soon as a slot shows free.
   */
  refused?: number;
  /** Cancels the wait: it rejects with the signal's reason, between steps or during one. */
  signal: AbortSignal;
  onStatus: (status: WaitStatus) => void;
  policy?: WaitPolicy;
  now?: () => number;
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>;
  random?: () => number;
};

export type WaitResult = { attempts: number; waitedMs: number };

/** Waits until a try to join gets in. Never gives up on its own: the player cancels through `signal`. */
export async function waitForSlot(opts: WaitOptions): Promise<WaitResult> {
  const { look, signal, policy = WAIT_POLICY, now = Date.now, sleep = sleepFor, random = Math.random } = opts;
  let refusals = opts.refused ?? 0;
  const since = now();
  const status: WaitStatus = {
    since,
    attempts: opts.tried ?? 0,
    count: null,
    trying: false,
    nextTryAt: refusals > 0 ? since + backoff(refusals, policy, random) : since,
  };
  const emit = () => opts.onStatus({ ...status, count: status.count && { ...status.count } });

  for (;;) {
    signal.throwIfAborted();
    if (look) status.count = await look(signal).catch(() => null);
    signal.throwIfAborted();
    const step = nextStep(status, now(), look !== undefined, policy);
    if (step.kind === "wait") {
      emit();
      await sleep(step.ms, signal);
      continue;
    }
    status.attempts++;
    status.trying = true;
    emit();
    const result = await opts.tryJoin(signal, status.count);
    status.trying = false;
    if (result === "joined") return { attempts: status.attempts, waitedMs: now() - since };
    refusals++;
    status.nextTryAt = now() + backoff(refusals, policy, random);
  }
}

/** Resolves after `ms`, or rejects with the signal's reason as soon as it aborts. */
export function sleepFor(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    const stop = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", stop);
      resolve();
    }, ms);
    signal.addEventListener("abort", stop, { once: true });
  });
}
