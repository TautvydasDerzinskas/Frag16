import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test, { type TestContext } from 'node:test'
import { replaceFiles } from '../src/main/replace-files.ts'

/** Three folders: new files, the folder they go to, and room for the backup. */
function folders(t: TestContext, from: Record<string, string>, to: Record<string, string>) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'frag16-replace-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  for (const [name, files] of Object.entries({ from, to }))
    for (const [file, text] of Object.entries(files)) {
      fs.mkdirSync(path.join(root, name, path.dirname(file)), { recursive: true })
      fs.writeFileSync(path.join(root, name, file), text)
    }
  const read = (file: string) => fs.readFileSync(path.join(root, 'to', file), 'utf8')
  const run = () => replaceFiles(path.join(root, 'from'), path.join(root, 'to'), path.join(root, 'backup'))
  return { root, read, run }
}

test('new files replace their namesakes and the rest stay', async t => {
  const { read, run } = folders(t, { a: 'new', 'deep/b': 'new' }, { a: 'old', 'deep/own': 'mine' })
  await run()
  assert.deepEqual([read('a'), read('deep/b'), read('deep/own')], ['new', 'new', 'mine'])
})

test('a file that cannot be replaced puts every other one back', async t => {
  const { root, read, run } = folders(t, { a: 'new', added: 'new', z: 'new' }, { a: 'old', z: 'old' })
  const rename = fs.promises.rename
  t.mock.method(fs.promises, 'rename', async (from: string, to: string) => {
    // As Windows does for a library a program has open.
    if (from === path.join(root, 'from', 'z')) throw Object.assign(Error('in use'), { code: 'EPERM' })
    return rename(from, to)
  })
  await assert.rejects(run(), /in use/)
  assert.deepEqual([read('a'), read('z')], ['old', 'old'])
  assert.equal(fs.existsSync(path.join(root, 'to', 'added')), false)
})

test('links are replaced as links', { skip: process.platform === 'win32' }, async t => {
  const { root, read, run } = folders(t, { target: 'new' }, { target: 'old' })
  for (const name of ['from', 'to']) fs.symlinkSync('target', path.join(root, name, 'link'))
  await run()
  assert.equal(fs.readlinkSync(path.join(root, 'to', 'link')), 'target')
  assert.equal(read('link'), 'new')
})
