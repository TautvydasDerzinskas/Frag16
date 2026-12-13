// The server list from the registry Worker, on the site's own origin.
import type { ServerList } from "@frag16/protocol";
import { LIST_PATH } from "../lib/site";

export async function fetchServers(signal?: AbortSignal): Promise<ServerList> {
  const response = await fetch(LIST_PATH, { signal, headers: { accept: "application/json" } });
  if (!response.ok) throw new Error(`The server list answered ${response.status}.`);
  return (await response.json()) as ServerList;
}
