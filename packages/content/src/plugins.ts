// Files a server's AMX Mod X plugins make clients download, from Frag16 Server's plugin catalog. Listed in the
// manifest, the game never falls back to its own downloader, which is slow and sometimes stalls for good. Node only.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** The part of a plugin in Frag16 Server's catalog (apps/server/src/games/cs16/amxx.ts) that says what clients download. */
export type PrecachePlugin = { id: string; precache?: readonly string[] };

/**
 * Catalog IDs a server's AMX Mod X configs turn on: the plugins plugins.ini names, and modes Frag16 Server installs
 * with a plugin list of their own, named plugins-<id>.ini (Zombie Plague).
 */
export function enabledPlugins(pluginsIni: string, configFiles: readonly string[]): Set<string> {
  const ids = pluginsIni.split(/\r?\n/).map((line) => line.trim().replace(/\.amxx$/i, ""));
  for (const file of configFiles) ids.push(/^plugins-(.+)\.ini$/i.exec(file)?.[1] ?? "");
  return new Set(ids.filter(Boolean));
}

/** What the enabled plugins of the server in `server` (its cstrike folder) precache, relative to cstrike/. */
export function pluginPrecache(server: string, catalog: readonly PrecachePlugin[]): string[] {
  const configs = join(server, "addons", "amxmodx", "configs");
  const ini = join(configs, "plugins.ini");
  if (!existsSync(ini)) return [];
  const enabled = enabledPlugins(readFileSync(ini, "utf8"), readdirSync(configs));
  return catalog.filter((plugin) => enabled.has(plugin.id)).flatMap((plugin) => plugin.precache ?? []);
}
