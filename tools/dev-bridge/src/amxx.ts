/**
 * AMX Mod X settings for the dev server. Frag16 Server builds AMX Mod X for Apple Silicon and Linux x64, so elsewhere
 * there is no bundle: the server then starts without plugins instead of failing Frag16 Server's "Required AMX Mod X
 * files" check.
 */
export function amxxSettings(bundle: string | null, plugins: string[]): { enabled: boolean; plugins: string[] } {
  return bundle ? { enabled: true, plugins } : { enabled: false, plugins: [] };
}
