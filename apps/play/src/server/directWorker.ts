import { parentPort, workerData } from "node:worker_threads";
import type { PlayContext, PlayServer } from "../../../server/src/web/play.ts";
import { createDirectContent } from "./direct";

let current: PlayServer | null = null;
const respond = createDirectContent({ ...(workerData as Omit<PlayContext, "running">), running: () => current });
parentPort?.on(
  "message",
  ({ id, path, search, server }: { id: number; path: string; search: string; server: PlayServer }) => {
    current = server;
    try {
      parentPort?.postMessage({ id, result: respond(path, new URLSearchParams(search)) }, []);
    } catch {
      parentPort?.postMessage({ id, result: { kind: "missing" } }, []);
    }
  },
);
