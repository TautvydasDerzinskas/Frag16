"use client";

// Keeps the match's spectator camera in step with the client's, which sends no message when it changes, so it is read
// a few times a second.
import { useEffect } from "react";
import type { MatchLink } from "./attach";
import { watch } from "./state";

const POLL_MS = 200;

export function useCamera(link: MatchLink): void {
  useEffect(() => {
    const source = link.spectator;
    if (!source) return;
    const tick = () => link.store.update((s) => watch(s, source.read()));
    tick();
    const timer = setInterval(tick, POLL_MS);
    return () => clearInterval(timer);
  }, [link]);
}
