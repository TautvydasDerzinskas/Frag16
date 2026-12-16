/** A same-origin play page gets a fresh ticket immediately before opening WebTransport. */
export type LocalPlay = {
  gamePort: number;
  servicePort: number;
  fingerprints: string[];
  ticket: string;
};

export const DEFAULT_SERVICES_PORT = 27023;

/** The game stays on its own UDP port. The shared services select it by this path. */
export const servicePath = (port: number) => `/servers/${port}/`;
