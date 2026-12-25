import assert from 'node:assert/strict'
import test from 'node:test'
import { LEFT_KEY, takeLeftNote } from '../src/renderer/left-note.ts'

/** A tab's session storage holding `saved`. */
function storage(saved: Record<string, string>) {
  const items = new Map(Object.entries(saved))
  return {
    items,
    getItem: (key: string) => items.get(key) ?? null,
    removeItem: (key: string) => void items.delete(key)
  }
}

test('says why the last match ended, once', () => {
  const tab = storage({
    [LEFT_KEY]: JSON.stringify({ server: 'Dust', reason: 'The server kicked you for being idle.' })
  })
  assert.equal(takeLeftNote(tab), 'Left Dust. The server kicked you for being idle.')
  assert.equal(tab.items.has(LEFT_KEY), false)
  assert.equal(takeLeftNote(tab), null)
})

test('reads the key the play page writes', () => {
  assert.equal(LEFT_KEY, 'frag16.play.left')
})

test('says nothing for no note, a broken one, or no storage', () => {
  assert.equal(takeLeftNote(storage({})), null)
  for (const raw of [
    '{',
    'null',
    '"text"',
    '{"server":"Dust"}',
    '{"server":" ","reason":"x"}',
    '{"server":1,"reason":"x"}'
  ]) {
    const tab = storage({ [LEFT_KEY]: raw })
    assert.equal(takeLeftNote(tab), null, raw)
    assert.equal(tab.items.has(LEFT_KEY), false, `${raw} is taken too`)
  }
  assert.equal(takeLeftNote(null), null)
  const refusing = {
    getItem: () => {
      throw new Error('denied')
    },
    removeItem: () => {}
  }
  assert.equal(takeLeftNote(refusing), null)
})
