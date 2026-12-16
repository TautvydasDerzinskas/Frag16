// A server's own files (its plugins' sounds, models and sprites, its own maps), kept per server in a folder the
// client's content reads above the map pack and Valve's game data, as that server's engine does. Before each join
// the client reads the list a Frag16 Server gives on its services port (GET /servers/<port>/frag16/files, apps/server client-files.ts),
// fetches what changed over HTTP from the same port, checks each file's size and SHA-256, and drops what the server no
// longer has. A server without the list (not Frag16's, or an older one) leaves the folder as it was: the engine's own
// download fills any gap, slowly.
import { createHash } from "node:crypto";
import { createReadStream, promises as fs } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { DEFAULT_SERVICES_PORT, servicePath, SERVER_FILES_PATH, type ServerFile, ServerFiles } from "@frag16/protocol";
import { inTurns } from "./a2s";
import { formatAddress, type ServerAddress } from "./link";

/** At most this much of a server's own files, in bytes: a server's plugins and maps, not a second game. */
export const MAX_SERVER_BYTES = 1024 * 1024 * 1024;
const LIST_TIMEOUT_MS = 4000;
/** A file that sends nothing for this long is given up on. */
const FILE_TIMEOUT_MS = 30_000;
const AT_ONCE = 4;

export type SyncProgress = { done: number; total: number; files: number; of: number };

export type SyncResult =
  /** The server listed its files, and the folder now holds them. */
  | { kind: "synced"; fetched: number; bytes: number; pack: string | null }
  /** The server has no list: not Frag16 Server, an older one, or its TCP port isn't open to us. */
  | { kind: "unlisted" };

type Fetch = (url: string, init: { signal: AbortSignal }) => Promise<Response>;

export type SyncOptions = {
  address: ServerAddress;
  /** Manual addresses have no service metadata. Try the default shared listener, then the legacy game port. */
  servicePort?: number | "discover";
  /** The server's folder, laid out as cstrike/. */
  folder: string;
  fetch: Fetch;
  signal?: AbortSignal;
  onProgress?: (progress: SyncProgress) => void;
};

function hashFile(file: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash("sha256");
    createReadStream(file)
      .on("error", reject)
      .on("data", (chunk) => hash.update(chunk))
      .on("end", () => resolve(hash.digest("hex")));
  });
}

/** Whether the folder already holds the file as listed. */
async function holds(folder: string, file: ServerFile): Promise<boolean> {
  const at = join(folder, ...file.path.split("/"));
  const stat = await fs.stat(at).catch(() => undefined);
  return !!stat?.isFile() && stat.size === file.size && (await hashFile(at).catch(() => "")) === file.sha256;
}

function downloadBase(address: ServerAddress, servicePort?: number) {
  return servicePort
    ? `http://${address.host}:${servicePort}${servicePath(address.port).slice(0, -1)}`
    : `http://${formatAddress(address)}`;
}
async function listFiles(opts: SyncOptions, base: string): Promise<ServerFiles | undefined> {
  const signal = AbortSignal.any([AbortSignal.timeout(LIST_TIMEOUT_MS), ...(opts.signal ? [opts.signal] : [])]);
  try {
    const response = await opts.fetch(`${base}${SERVER_FILES_PATH}`, { signal });
    if (!response.ok) return undefined;
    const parsed = ServerFiles.safeParse(await response.json());
    return parsed.success ? parsed.data : undefined;
  } catch (error) {
    if (opts.signal?.aborted) throw error;
    return undefined;
  }
}

/** Fetches one file into place: whole and as listed, or not at all. */
async function fetchFile(
  opts: SyncOptions,
  base: string,
  file: ServerFile,
  onBytes: (n: number) => void,
): Promise<void> {
  const url = `${base}/${file.path.split("/").map(encodeURIComponent).join("/")}`;
  const idle = new AbortController();
  let timer = setTimeout(() => idle.abort(), FILE_TIMEOUT_MS);
  const signal = AbortSignal.any([idle.signal, ...(opts.signal ? [opts.signal] : [])]);
  try {
    const response = await opts.fetch(url, { signal });
    if (!response.ok || !response.body) throw Error(`The server didn't send ${file.path} (HTTP ${response.status}).`);
    const hash = createHash("sha256");
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of response.body) {
      clearTimeout(timer);
      timer = setTimeout(() => idle.abort(), FILE_TIMEOUT_MS);
      size += chunk.length;
      if (size > file.size) throw Error(`${file.path} is bigger than the server said.`);
      hash.update(chunk);
      chunks.push(chunk);
      onBytes(chunk.length);
    }
    if (size !== file.size || hash.digest("hex") !== file.sha256) throw Error(`${file.path} didn't arrive whole.`);
    const target = join(opts.folder, ...file.path.split("/"));
    await fs.mkdir(dirname(target), { recursive: true });
    const part = `${target}.part`;
    await fs.writeFile(part, chunks);
    await fs.rename(part, target);
  } finally {
    clearTimeout(timer);
  }
}

/** Every file under `folder`, as paths relative to it with `/`. */
async function filesIn(folder: string): Promise<string[]> {
  const entries = await fs.readdir(folder, { recursive: true, withFileTypes: true }).catch(() => []);
  return entries
    .filter((e) => e.isFile())
    .map((e) => relative(folder, join(e.parentPath, e.name)).split(sep).join("/"));
}

/** Brings the server's folder in line with its list. Throws when a listed file can't be fetched. */
export async function syncServerFiles(opts: SyncOptions): Promise<SyncResult> {
  const { servicePort } = opts;
  const discover = servicePort === "discover";
  let base = downloadBase(opts.address, discover ? DEFAULT_SERVICES_PORT : servicePort);
  let list = await listFiles(opts, base);
  if (!list && discover) {
    base = downloadBase(opts.address);
    list = await listFiles(opts, base);
  }
  if (!list) return { kind: "unlisted" };
  const listed = list.files;
  const total = listed.reduce((n, f) => n + f.size, 0);
  if (total > MAX_SERVER_BYTES) throw Error("The server's own files come to more than 1 GB, so they aren't fetched.");

  // On a folder that ignores case, two names that differ only in case are one file: the last listed is kept.
  const wanted = new Map(listed.map((f) => [f.path.toLowerCase(), f]));
  await fs.mkdir(opts.folder, { recursive: true });
  for (const path of await filesIn(opts.folder)) {
    if (!wanted.has(path.toLowerCase())) await fs.rm(join(opts.folder, ...path.split("/")), { force: true });
  }

  const missing: ServerFile[] = [];
  for (const file of wanted.values()) if (!(await holds(opts.folder, file))) missing.push(file);
  const progress: SyncProgress = {
    done: 0,
    total: missing.reduce((n, f) => n + f.size, 0),
    files: 0,
    of: missing.length,
  };
  opts.onProgress?.({ ...progress });
  await inTurns(missing, AT_ONCE, async (file) => {
    await fetchFile(opts, base, file, (n) => {
      progress.done += n;
      opts.onProgress?.({ ...progress });
    });
    progress.files++;
    opts.onProgress?.({ ...progress });
  });
  return { kind: "synced", fetched: missing.length, bytes: progress.total, pack: list.pack };
}
