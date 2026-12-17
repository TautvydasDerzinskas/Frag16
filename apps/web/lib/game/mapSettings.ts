// What a map needs from the engine's settings, whatever the player chose. Set as each map loads: before connecting
// for the map the join expects, and as the engine opens the map it actually loads (engine/mapLoads.ts), at every map
// change too. Pure, so it is unit tested.

/**
 * Maps whose world the engine draws from vertex buffers (`gl_vbo 1`): one draw per texture and lightmap page in view,
 * where the browser's renderer otherwise makes two draws for every surface (docs/game-client.md, Frame rate). That
 * pays off on maps with expensive views. On de_overpass the intro camera barely gained, but turning at spawn went
 * from 80–99 to 146 frames a second. On de_dust2 it ran 10–20% slower. The WebGL build also skips bullet holes
 * on walls when drawing from vertex buffers.
 *
 * To add a map, write its name here in lower case, once its frame rate with and without shows it gains.
 */
export const VBO_MAPS: readonly string[] = ["csgo_mirage", "de_aztec_go", "de_dust2_extra", "de_overpass"];

/** The console commands that set the engine up for `map`. Each map sets them all, so it undoes the map before. */
export function mapCommands(map: string): string[] {
  return [`gl_vbo ${VBO_MAPS.includes(map.toLowerCase()) ? 1 : 0}`];
}
