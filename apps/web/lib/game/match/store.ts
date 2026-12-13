// Holds the match state for the in-game screens. React reads it with useSyncExternalStore (see useMatch).
import { apply, initialState, type MatchState } from "./state";

type Message = Parameters<typeof apply>[1];

export class MatchStore {
  private state: MatchState = initialState();
  private readonly listeners = new Set<() => void>();

  readonly get = (): MatchState => this.state;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  dispatch(message: Message, now = Date.now()): void {
    this.update((s) => apply(s, message, now));
  }

  update(change: (state: MatchState) => MatchState): void {
    const next = change(this.state);
    if (next === this.state) return;
    this.state = next;
    for (const listener of this.listeners) listener();
  }
}
