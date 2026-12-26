// Where the container's own page is: `/`, or a proxy's path to it. The page says how far up it is in data-root
// (scripts/build.ts, and web/http.ts for the sign-in), so addresses hold wherever it was opened.
let root: string | undefined

/** Worked out once: the page puts the shown server's address in the bar (docker/main.ts), and data-root is about the
 * address it was opened at. */
export const pageRoot = (): string =>
  (root ??= new URL(document.documentElement.dataset.root || './', location.href).href)
