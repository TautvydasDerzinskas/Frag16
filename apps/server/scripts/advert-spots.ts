// Merges the spots the advertisement editor saved (/ad, with FRAG16_ADVERT_EDITOR=1) into the repo's
// native/adverts/spots.ini: npm run adverts:import -w apps/server -- <engine folder>
// The engine folder is the one the dev server ran from (.cache/dev-server/engine); the saved spots are in
// cstrike/addons/amxmodx/data/frag16_advert_spots.ini under it. The merge itself is mergeSpots (src/main/advert.ts), which
// takes parsed spots, so spots from any other source can go through it too.
import fs from 'node:fs'
import path from 'node:path'
import { ALL_MAPS } from '../src/games/cs16/maps.ts'
import { parseSpots, writeSpots, type SpotsByMap } from '../src/shared/advert-spots.ts'
import { advertSavedSpots, mergeSpots } from '../src/main/advert.ts'
import { isEntry } from './entry.ts'

/** The repo's spots file. */
export const REPO_SPOTS = path.join(import.meta.dirname, '..', 'native', 'adverts', 'spots.ini')

/** The saved spots file in an engine folder. */
export const savedFile = (engine: string): string => path.join(engine, 'cstrike', 'addons', advertSavedSpots)

/** The comment lines a spots file starts with, kept when the file is written again. */
export function leadingComment(text: string): string {
  const lines: string[] = []
  for (const line of text.split(/\r?\n/)) {
    if (!/^[;#]/.test(line)) break
    lines.push(line.replace(/^[;#] ?/, ''))
  }
  while (lines.at(-1) === '') lines.pop()
  return lines.join('\n')
}

export type Import = {
  /** The new contents of the repo's file. */
  text: string
  /** The spots of each map with any, in map order. */
  counts: [string, number][]
  /** The maps of `maps` that still have none. */
  without: string[]
}

/** What the repo's file becomes with the saved spots merged in, from the texts of both files. */
export function importSpots(repo: string, saved: string, maps: readonly string[] = ALL_MAPS): Import {
  const merged: SpotsByMap = mergeSpots(parseSpots(repo), parseSpots(saved))
  const text = writeSpots(merged, leadingComment(repo))
  const counts = [...merged]
    .map(([map, list]): [string, number] => [map, list.length])
    .sort(([a], [b]) => (a < b ? -1 : 1))
  const without = maps.filter(map => !merged.get(map.toLowerCase())?.length)
  return { text: text.endsWith('\n') ? text : text + '\n', counts, without }
}

/** Runs the import for an engine folder: writes the repo's file when it changes and returns the report lines. */
export function run(engine: string, repoFile: string = REPO_SPOTS, maps: readonly string[] = ALL_MAPS): string[] {
  const file = savedFile(engine)
  if (!fs.existsSync(file)) throw Error(`No saved spots at ${file}. Place some with /ad first.`)
  const repo = fs.readFileSync(repoFile, 'utf8')
  const result = importSpots(repo, fs.readFileSync(file, 'utf8'), maps)
  const changed = result.text !== repo
  if (changed) fs.writeFileSync(repoFile, result.text)
  return [
    changed ? `Updated ${repoFile}.` : `${repoFile} is already up to date.`,
    ...result.counts.map(([map, count]) => `  ${map}: ${count} ${count === 1 ? 'spot' : 'spots'}`),
    result.without.length
      ? `${result.without.length} maps still have no spots: ${result.without.join(', ')}`
      : 'Every map has spots.'
  ]
}

if (isEntry(import.meta.url)) {
  const engine = process.argv[2]
  if (!engine) {
    console.error('Usage: npm run adverts:import -w apps/server -- <engine folder>')
    process.exit(2)
  }
  try {
    console.log(run(path.resolve(engine)).join('\n'))
  } catch (error) {
    console.error(error instanceof Error ? error.message : error)
    process.exit(1)
  }
}
