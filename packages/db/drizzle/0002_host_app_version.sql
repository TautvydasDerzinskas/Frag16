-- Outpost became Frag16 Self-hosted Server: a game server keeps the version of the app that hosts it under the new name.
ALTER TABLE "game_servers" RENAME COLUMN "outpost_version" TO "app_version";
