// What a map needs from the engine's settings, whatever the player chose. Set as each map loads: before connecting
// for the map the join expects, and as the engine opens the map it actually loads (engine/mapLoads.ts), at every map
// change too. Pure, so it is unit tested.

/**
 * Maps whose world the engine draws from vertex buffers (`gl_vbo 1`): one draw per texture and lightmap page in view,
 * where the browser's renderer otherwise makes two draws for every surface (docs/game-client.md, Frame rate). That
 * pays off only on a map whose visibility data leaves thousands of surfaces in view at once, such as one built inside a
 * single big sky box: de_dust2_extra keeps about 7,500 in view (de_dust2 590), and ran at 44 frames a second without
 * and 156 with. Elsewhere it costs: de_dust2 ran 10–20% slower with it, and with it the renderer leaves out bullet
 * holes on walls (it draws them straight from the engine's memory, which its WebGL build skips).
 *
 * To add a map, write its name here in lower case, once its frame rate with and without shows it gains.
 */
export const VBO_MAPS: readonly string[] = ["de_dust2_extra"];

/** The console commands that set the engine up for `map`. Each map sets them all, so it undoes the map before. */
export function mapCommands(map: string): string[] {
  return [`gl_vbo ${VBO_MAPS.includes(map.toLowerCase()) ? 1 : 0}`];
}
