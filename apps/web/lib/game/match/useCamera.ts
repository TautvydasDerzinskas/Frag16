"use client";

// Keeps the match's spectator camera in step with the client's, which sends no message when it changes, so it is read
// a few times a second; and steers a dead player's camera to a teammate in first person, or the free camera once the
// team has fallen (camera.ts).
import { useEffect } from "react";
import type { MatchLink } from "./attach";
import { idleCamera, steerCamera } from "./camera";
import { watch } from "./state";

const POLL_MS = 200;

export function useCamera(link: MatchLink, me: number | null): void {
  useEffect(() => {
    const source = link.spectator;
    if (!source) return;
    let plan = idleCamera();
    const nameOf = (index: number) => link.players?.read().find((p) => p.index === index)?.name;
    const tick = () => {
      link.store.update((s) => watch(s, source.read()));
      const step = steerCamera(plan, link.store.get(), me, nameOf, Date.now());
      plan = step.plan;
      if (step.command) link.command(step.command);
    };
    tick();
    const timer = setInterval(tick, POLL_MS);
    return () => clearInterval(timer);
  }, [link, me]);
}
