// One-time setup for a fresh clone, safe to run again: installs dependencies for the web platform and Frag16 Server,
// creates .env, links the CS 1.6 game data, downloads the pinned web client build and migrates the database when
// one is reachable. Uses only Node's standard library, so it runs before anything is installed.
//
//   npm run setup
//   npm run setup -- --game-data "/path/to/Half-Life"   folder holding valve/ and cstrike/
//   npm run setup -- --amxx                             also build AMX Mod X for Frag16 Server (Apple Silicon)
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { linkGameData } from "./game-data.ts";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SERVER_APP = join(ROOT, "apps", "server");
const args = process.argv.slice(2);
const option = (name: string): string | undefined => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const windows = process.platform === "win32";
const notes: string[] = [];

function run(command: string, commandArgs: string[], cwd = ROOT): boolean {
  console.log(`\n> ${command} ${commandArgs.join(" ")}${cwd === ROOT ? "" : `   (in ${cwd.slice(ROOT.length + 1)})`}`);
  const result = spawnSync(command, commandArgs, { cwd, stdio: "inherit", shell: windows });
  return result.status === 0;
}

function step(title: string): void {
  console.log(`\n== ${title}`);
}

// 1. Node
const major = Number(process.versions.node.split(".")[0]);
if (major < 24) {
  console.error(`Node 24 or newer is required; this is ${process.version}.`);
  process.exit(1);
}

// 2. Dependencies. Frag16 Server keeps its own lockfile (Electron tooling), so it installs separately.
step("Dependencies");
for (const dir of [ROOT, SERVER_APP]) {
  const fresh = !existsSync(join(dir, "node_modules"));
  if (!run("npm", [fresh ? "ci" : "install", "--no-audit", "--no-fund"], dir)) process.exit(1);
}

// 3. Environment file
step("Environment");
if (existsSync(join(ROOT, ".env"))) console.log(".env already exists, left as it is.");
else {
  copyFileSync(join(ROOT, ".env.example"), join(ROOT, ".env"));
  console.log("Created .env from .env.example.");
}

// 4. Game data: the folder holding valve/ and cstrike/. Valve's files are never committed; each machine links its own.
step("Game data");
const target = join(SERVER_APP, "server-data");
const steamFolders: Partial<Record<NodeJS.Platform, string[]>> = {
  darwin: [join(homedir(), "Library", "Application Support", "Steam", "steamapps", "common", "Half-Life")],
  win32: [
    "C:\\Program Files (x86)\\Steam\\steamapps\\common\\Half-Life",
    "C:\\Program Files\\Steam\\steamapps\\common\\Half-Life",
  ],
  linux: [
    join(homedir(), ".steam", "steam", "steamapps", "common", "Half-Life"),
    join(homedir(), ".local", "share", "Steam", "steamapps", "common", "Half-Life"),
  ],
};
const steam = steamFolders[process.platform] ?? [];
const game = linkGameData(target, steam, option("--game-data") ?? process.env.GAME_DATA_DIR);
if (game.status === "using") console.log(`Using ${target}${game.source === target ? "" : ` -> ${game.source}`}.`);
else if (game.status === "linked" || game.status === "relinked") {
  console.log(`${game.status === "relinked" ? "Relinked" : "Linked"} apps/server/server-data -> ${game.found}`);
} else if (game.status === "blocked") {
  notes.push(
    `apps/server/server-data exists but has no valve/gfx.wad or cstrike/liblist.gam. Move it aside and run setup again to link ${game.found}.`,
  );
} else {
  notes.push(
    "No CS 1.6 game data found. Install Counter-Strike on Steam, or copy a folder holding valve/ and cstrike/ to this machine, then run `npm run setup -- --game-data <folder>`.",
  );
}

// 5. Web client build: the pinned Counter-Strike client for the browser engine, checked by hash.
step("Web client build");
if (!run("npm", ["run", "vendor", "-w", "@frag16/dev-content"]))
  notes.push("Downloading the web client build failed; run `npm run vendor -w @frag16/dev-content` again later.");

// 6. AMX Mod X for Frag16 Server (Apple Silicon only, needs Xcode command line tools, git and python3).
if (args.includes("--amxx")) {
  step("AMX Mod X");
  if (!run("npm", ["run", "build:amxx"], SERVER_APP)) notes.push("The AMX Mod X build failed; see the output above.");
} else if (
  process.platform === "darwin" &&
  process.arch === "arm64" &&
  !existsSync(join(SERVER_APP, "build", "amxx-darwin-arm64", "amxmodx.dylib"))
) {
  notes.push(
    "AMX Mod X isn't built yet. Frag16 Server and `npm run dev:server` need it for plugins: run `npm run setup -- --amxx` (a few minutes).",
  );
}

// 7. Database: migrate when Postgres is reachable.
step("Database");
if (!run("npm", ["run", "db:migrate"])) {
  notes.push(
    "Postgres or Redis isn't reachable yet. Start them (`docker compose up -d`, or local installs with a database named frag16_dev), then run `npm run db:migrate`.",
  );
}

console.log("\n== Done");
for (const note of notes) console.log(`- ${note}`);
console.log(`
Web platform:  npm run dev:gateway, npm run dev:worker, npm run dev:web   (http://localhost:3000)
Frag16 Server app:   npm run server
Web client:    npm run dev:content, npm run dev:server, npm run dev:bridge, then http://localhost:3000/dev/engine?connect=1`);
