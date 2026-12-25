import assert from 'node:assert/strict'
import test from 'node:test'

// Opened at the container's root, the page shows its first server's address. Its calls then went to
// /servers/1/servers/1/api/, which isn't there.
test("the page's root stays where it was opened, whatever address it shows later", async () => {
  const scope = globalThis as unknown as Record<string, unknown>
  scope.document = { documentElement: { dataset: { root: './' } } }
  scope.location = { href: 'https://host/control/' }
  try {
    const { pageRoot } = await import('../src/renderer/page-root.ts')
    assert.equal(pageRoot(), 'https://host/control/')
    scope.location = { href: 'https://host/control/servers/1/' }
    assert.equal(pageRoot(), 'https://host/control/')
  } finally {
    delete scope.document
    delete scope.location
  }
})
