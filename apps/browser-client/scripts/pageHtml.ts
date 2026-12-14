// The web play page's HTML (scripts/page.ts): the service it plays through, and its content security policy. Pure, so
// it's unit tested.

/** The service's origin, from FRAG16_SERVICE. Throws for anything but an http(s) origin. */
export function serviceOrigin(text: string): string {
  const url = new URL(text);
  if ((url.protocol !== "https:" && url.protocol !== "http:") || url.origin !== text.replace(/\/$/, ""))
    throw Error(`FRAG16_SERVICE must be an origin, such as https://play.frag16.com, not ${text}`);
  return url.origin;
}

/**
 * The page's content security policy: its own files, and the service for the game's files and its link. The engine
 * runs the JavaScript its WebAssembly side modules carry (Emscripten's EM_ASM), so scripts need 'unsafe-eval'; they
 * still come from frag16.com alone.
 */
export function pagePolicy(service: string): string {
  const socket = service.replace(/^http/, "ws");
  return [
    "default-src 'self'",
    "script-src 'self' 'unsafe-eval' 'wasm-unsafe-eval' blob:",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "media-src 'self' blob:",
    "font-src 'self' data:",
    `connect-src 'self' ${service} ${socket} blob: data:`,
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join("; ");
}

/** The page's HTML from its template, naming `service`. */
export function pageHtml(template: string, service: string): string {
  return template.replace("%POLICY%", pagePolicy(service)).replace("%SERVICE%", service);
}
