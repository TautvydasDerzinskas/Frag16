/** One row of the public server list, as served by GET /api/servers and rendered on the Servers tab. */
export type ServerListing = {
  id: string;
  name: string;
  map: string;
  players: number;
  bots: number;
  slots: number;
  password: boolean;
  tags: string[];
  amxx: boolean;
  /** Browser play available (host runs the bridge and is connected). */
  web: boolean;
  region: string | null;
  /** host:port for desktop clients, when the game port is public. */
  address: string | null;
  updatedAt: number;
};

export type ServersSnapshot = {
  generatedAt: number;
  servers: ServerListing[];
  totals: { servers: number; players: number };
};
