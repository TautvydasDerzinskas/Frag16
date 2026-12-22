// Keeps our own copies of the code native/build.py builds AMX Mod X and its plugins from, so a repository its owner
// deletes, renames or rewrites can't stop our builds. native/sources.json names each one's repository and revision. To
// move one, change its revision there, then:
//   npm run pin:sources -- 2027-01-20             needs gh and Wrangler, signed in, and git
//   npm run pin:sources -- 2027-01-20 --dry-run   makes the archives, and publishes and writes nothing
// This archives every source at its revision, puts the archives on a new release of frag16-other-assets and writes their
// SHA-256 to native/sources.json, then copies the release to the backup. Never delete the older releases:
// older commits of Frag16 build from them.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { backUpPinned, sourcesRelease } from './backup.ts'
import { isEntry } from './entry.ts'
import { pinned } from './pinned.ts'

export interface Source {
  /** Where native/build.py works on it. */
  folder: string
  /** Its repository on GitHub. */
  project: string
  revision: string
  /** The Git pathspecs to keep, where not all of it is needed or ours to share. */
  paths?: string[]
  /** What goes before the paths in the archive: the folder, unless the repository's own paths already start with it. */
  prefix?: string
  sha256: string
}

export interface SourcePins {
  release: string
  sources: Source[]
}

export const PINS_FILE = path.join(import.meta.dirname, '../native/sources.json')
const REPOSITORY = 'TautvydasDerzinskas/frag16-other-assets'

/** The name of a source's archive, which native/build.py's archive_name() gives too. */
export const archiveName = ({ project, revision }: Source): string =>
  `${project.split('/')[1]}-${revision.slice(0, 8)}.tar.gz`

const run = (command: string, args: string[]): string =>
  execFileSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim()

/** Archives `source` from the Git repository `repo` into `folder`, with the line ends its files were committed with:
 * Git would otherwise convert them on Windows, where the patches would not apply. Returns the archive's path. */
export function archive(repo: string, source: Source, folder: string): string {
  const file = path.join(folder, archiveName(source))
  const prefix = source.prefix ?? source.folder + '/'
  const settings = ['-C', repo, '-c', 'core.autocrlf=false']
  const output = ['--format=tar.gz', `--prefix=${prefix}`, '-o', file]
  run('git', [...settings, 'archive', ...output, source.revision, '--', ...(source.paths ?? [])])
  return file
}

const notes = (sources: Source[]) =>
  `The source code Frag16 Server builds AMX Mod X, Metamod-P and War3FT from, unchanged, at the revisions its \`native/sources.json\` pins. Never delete this release: Frag16's builds download from it.

| Archive | From | Kept |
|---|---|---|
${sources
  .map(source => {
    const { project, revision, paths } = source
    const from = `[${project}](https://github.com/${project}) at \`${revision}\``
    return `| \`${archiveName(source)}\` | ${from} | ${paths ? paths.map(name => `\`${name}\``).join(', ') : 'everything'} |`
  })
  .join('\n')}

Each keeps its authors' copyright and licence notices.
`

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { 'dry-run': { type: 'boolean' } } })
  const [date] = positionals
  if (!date || !/^\d{4}-\d\d-\d\d$/.test(date)) throw Error('Usage: npm run pin:sources -- <yyyy-mm-dd> [--dry-run]')
  const release = 'plugin-sources-' + date
  const { sources } = JSON.parse(fs.readFileSync(PINS_FILE, 'utf8')) as SourcePins
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'frag16-sources-'))
  try {
    const folder = path.join(work, 'files')
    fs.mkdirSync(folder)
    const pins: SourcePins = {
      release,
      sources: sources.map((source, index) => {
        const { project, revision } = source
        console.log(`Archiving ${project} at ${revision.slice(0, 8)}…`)
        const repo = path.join(work, String(index))
        run('git', ['init', '-q', repo])
        run('git', ['-C', repo, 'fetch', '-q', '--depth=1', `https://github.com/${project}`, revision])
        return { ...source, sha256: pinned(archive(repo, source, folder)).sha256 }
      })
    }
    for (const source of pins.sources) console.log(source.sha256, archiveName(source))
    if (values['dry-run']) return
    console.log(`Publishing ${release}…`)
    const body = path.join(work, 'notes.md')
    fs.writeFileSync(body, notes(pins.sources))
    const files = fs.readdirSync(folder).map(file => path.join(folder, file))
    const options = ['--latest=false', '--title', `Plugin sources, ${date}`, '--notes-file', body]
    run('gh', ['release', 'create', release, '-R', REPOSITORY, ...options, ...files])
    fs.writeFileSync(PINS_FILE, JSON.stringify(pins, null, 2) + '\n')
    await backUpPinned(sourcesRelease(release))
    console.log(`Pinned ${release} in native/sources.json. Commit it on a branch, and CI builds from it.`)
  } finally {
    fs.rmSync(work, { recursive: true, force: true })
  }
}

if (isEntry(import.meta.url)) await main()
