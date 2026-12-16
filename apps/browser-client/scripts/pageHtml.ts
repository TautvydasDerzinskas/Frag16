/**
 * The page's content security policy: its own files, and the game host's WebTransport endpoint. The engine
 * runs the JavaScript its WebAssembly side modules carry (Emscripten's EM_ASM), so scripts need 'unsafe-eval'; they
 * still come from frag16.com alone.
 */
export function pagePolicy(): string {
  return [
    "default-src 'self'",
    "script-src 'self' 'unsafe-eval' 'wasm-unsafe-eval' blob:",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "media-src 'self' blob:",
    "font-src 'self' data:",
    `connect-src 'self' https: blob: data:`,
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join("; ");
}

/** The page's HTML from its template. */
export function pageHtml(template: string): string {
  return template.replace("%POLICY%", pagePolicy());
}
