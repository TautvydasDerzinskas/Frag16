export const DEFAULT_SERVICES_PORT = 27023;

/** The game stays on its own UDP port. The shared services select it by this path. */
export const servicePath = (port: number) => `/servers/${port}/`;
