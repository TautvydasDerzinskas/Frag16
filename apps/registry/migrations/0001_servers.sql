-- Servers the registry lists: one row per public address (ip, port), refreshed by each check. Times are in
-- milliseconds. Only a hash of each server's unregister token is kept.
CREATE TABLE servers (
  id TEXT PRIMARY KEY,
  ip TEXT NOT NULL,
  port INTEGER NOT NULL,
  token_hash TEXT NOT NULL,
  country TEXT,
  name TEXT NOT NULL,
  map TEXT NOT NULL,
  players INTEGER NOT NULL,
  bots INTEGER NOT NULL,
  slots INTEGER NOT NULL,
  mode TEXT NOT NULL,
  version TEXT NOT NULL,
  registered_at INTEGER NOT NULL,
  ok_at INTEGER NOT NULL,
  checked_at INTEGER NOT NULL,
  failures INTEGER NOT NULL DEFAULT 0,
  UNIQUE (ip, port)
);

CREATE INDEX servers_checked_at ON servers (checked_at);
