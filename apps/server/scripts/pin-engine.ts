// Moves Frag16 to newer engine builds, by hand. FWGS keeps only its latest build, so Frag16 keeps the ones it was tested
// with on a release of its own, and src/main/engine-pin.ts names their sizes and SHA-256. This gathers FWGS's current
// builds and their source code (the GPL asks for both), puts them on a new pre-release and writes the pin:
//   npm run pin:engine -- 2027-01-20                           needs gh, signed in, and git
//   npm run pin:engine -- 2027-01-20 --client-run <run id>     the CS module from that run of FWGS/cs16-client's CI,
//                                                              for when its release lacks a system's file
//   npm run pin:engine -- 2027-01-20 --dry-run                 gathers the files, and publishes and writes nothing
// Commit the new pin on a branch: CI then tests the builds on Linux and Windows. A pin that fails is never merged, and
// installs stay on the one before.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { parseArgs } from 'node:util'
import type { EnginePin, PinnedFile } from '../src/main/engine-pin.ts'
import { builds } from '../src/main/runtime.ts'
import { isEntry } from './entry.ts'

const PIN_FILE = path.join(import.meta.dirname, '../src/main/engine-pin.ts')
const REPOSITORY = 'TautvydasDerzinskas/Frag16'
const ENGINE = 'FWGS/xash3d-fwgs'
const CLIENT = 'FWGS/cs16-client'
/** FWGS/cs16-client's names for its CI artifacts, which hold the files of its release. */
const ARTIFACTS = ['macOS-arm64', 'macOS-x86_64', 'Linux-amd64', 'Windows-amd64']

const engineFiles = Object.values(builds).map(([engine]) => engine)
const clientFiles = Object.values(builds).map(([, client]) => client)

const run = (command: string, args: string[], cwd?: string): string =>
  execFileSync(command, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim()

/** engine-pin.ts with `pin` in place of the one it has. */
export function withPin(source: string, pin: EnginePin): string {
  const start = source.indexOf('export const ENGINE_PIN')
  if (start < 0) throw Error('engine-pin.ts has no ENGINE_PIN.')
  const files = Object.entries(pin.files).map(
    ([name, { size, sha256 }]) => `    '${name}': {\n      size: ${size},\n      sha256: '${sha256}'\n    }`
  )
  return `${source.slice(0, start)}export const ENGINE_PIN: EnginePin = {
  release: '${pin.release}',
  engine: '${pin.engine}',
  client: '${pin.client}',
  files: {
${files.join(',\n')}
  }
}
`
}

export function pinned(file: string): PinnedFile {
  const data = fs.readFileSync(file)
  return { size: data.length, sha256: createHash('sha256').update(data).digest('hex') }
}

/** The commit a rolling release was built from, in full. */
const releaseCommit = (repo: string): string => {
  const target = run('gh', ['api', `repos/${repo}/releases/tags/continuous`, '--jq', '.target_commitish'])
  return run('gh', ['api', `repos/${repo}/commits/${target}`, '--jq', '.sha'])
}

function releaseFiles(repo: string, names: string[], folder: string): void {
  run('gh', ['release', 'download', 'continuous', '-R', repo, '-D', folder, ...names.flatMap(name => ['-p', name])])
}

function runFiles(id: string, folder: string): string {
  const { head_sha: commit } = JSON.parse(run('gh', ['api', `repos/${CLIENT}/actions/runs/${id}`])) as {
    head_sha: string
  }
  for (const name of ARTIFACTS) run('gh', ['run', 'download', id, '-R', CLIENT, '-n', name, '-D', folder])
  return commit
}

/** The source code of `repo` at `commit`, with its submodules, as one archive. */
function source(repo: string, commit: string, folder: string, work: string, extra: string[] = []): void {
  const name = `${repo.split('/')[1]}-${commit.slice(0, 8)}-source`
  const checkout = path.join(work, name)
  run('git', ['init', '-q', checkout])
  run('git', ['fetch', '-q', '--depth=1', `https://github.com/${repo}`, commit], checkout)
  run('git', ['checkout', '-q', 'FETCH_HEAD'], checkout)
  run('git', ['submodule', 'update', '-q', '--init', '--recursive', '--depth=1', '--jobs=8'], checkout)
  for (const module of extra)
    run('git', ['submodule', 'update', '-q', '--init', '--checkout', '--recursive', '--depth=1', module], checkout)
  run('tar', ['-czf', path.join(folder, name + '.tar.gz'), '--exclude=.git', '-C', work, name])
}

const notes = (engine: string, client: string) =>
  `The Xash3D engine and Counter-Strike server module Frag16 Server installs, built by FWGS and unchanged. This is not a version of Frag16: [get Frag16 here](https://github.com/${REPOSITORY}/releases/latest).

- Engine: [${ENGINE}](https://github.com/${ENGINE}) at \`${engine}\`
- CS server module and YaPB: [${CLIENT}](https://github.com/${CLIENT}) at \`${client}\`

The \`-source.tar.gz\` files hold the matching source code, with its submodules and licences.
`

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { 'client-run': { type: 'string' }, 'dry-run': { type: 'boolean' } }
  })
  const [date] = positionals
  if (!date || !/^\d{4}-\d\d-\d\d$/.test(date))
    throw Error('Usage: npm run pin:engine -- <yyyy-mm-dd> [--client-run <run id>] [--dry-run]')
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'frag16-pin-'))
  try {
    const folder = path.join(work, 'files')
    fs.mkdirSync(folder)
    console.log("Downloading FWGS's builds…")
    const engine = releaseCommit(ENGINE)
    releaseFiles(ENGINE, engineFiles, folder)
    let client: string
    if (values['client-run']) client = runFiles(values['client-run'], folder)
    else {
      client = releaseCommit(CLIENT)
      releaseFiles(CLIENT, clientFiles, folder)
    }
    const names = [...engineFiles, ...clientFiles]
    const missing = names.filter(name => !fs.existsSync(path.join(folder, name)))
    if (missing.length)
      throw Error(`FWGS has no ${missing.join(', ')} now. Try again later, or give an earlier run with --client-run.`)
    // A build published while its files came down would mix two versions.
    if (releaseCommit(ENGINE) !== engine) throw Error('FWGS published a new engine meanwhile. Run this again.')
    const pin: EnginePin = {
      release: 'engine-' + date,
      engine,
      client,
      files: Object.fromEntries(names.map(name => [name, pinned(path.join(folder, name))]))
    }
    console.log('Gathering the source code…')
    // The server's text menu comes from maintui, which a plain checkout leaves out.
    source(ENGINE, engine, folder, work, ['3rdparty/maintui'])
    source(CLIENT, client, folder, work)
    const text = withPin(fs.readFileSync(PIN_FILE, 'utf8'), pin)
    if (values['dry-run']) {
      for (const file of fs.readdirSync(folder)) console.log(file, fs.statSync(path.join(folder, file)).size)
      console.log(text)
      return
    }
    console.log(`Publishing ${pin.release}…`)
    const body = path.join(work, 'notes.md')
    fs.writeFileSync(body, notes(engine, client))
    const files = fs.readdirSync(folder).map(file => path.join(folder, file))
    const options = ['--prerelease', '--latest=false', '--title', `Engine builds, ${date}`, '--notes-file', body]
    run('gh', ['release', 'create', pin.release, '-R', REPOSITORY, ...options, ...files])
    fs.writeFileSync(PIN_FILE, text)
    console.log(`Pinned ${pin.release} in src/main/engine-pin.ts. Commit it on a branch, and CI tests it.`)
  } finally {
    fs.rmSync(work, { recursive: true, force: true })
  }
}

if (isEntry(import.meta.url)) await main()
