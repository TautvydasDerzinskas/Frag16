// The engine's and the Counter-Strike client's build files (packages/content ENGINE_MODULES and EXTRA_PACKS): the
// engine's from xash3d-fwgs on npm, the client's downloaded from jsDelivr and checked against their pins. Both builds
// take them: the page's (page.ts) serves them from frag16.com, the service's (build.ts) lists them in its manifests.
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { CS16_VERSION, ENGINE_MODULES, EXTRA_PACKS, fetchClient } from "@frag16/content/node";
import type { ContentFile, EngineModule, EngineModuleName } from "@frag16/protocol";

export const app = resolve(import.meta.dirname, "..");
export const repo = resolve(app, "../..");

type BuildFile = { from: "engine" | "client"; path: string };

/** Where each build's files are on this machine, the client's fetched first when they aren't. */
async function sources(): Promise<Record<BuildFile["from"], string>> {
  const client = join(repo, ".cache", "vendor", `cs16-client@${CS16_VERSION}`);
  await fetchClient(client);
  const engine = dirname(createRequire(join(app, "package.json")).resolve("xash3d-fwgs/xash.wasm"));
  return { engine, client };
}

/** Copies the build files into `out`, in the folders packages/content buildFiles reads them from. */
export async function copyBuildFiles(out: string): Promise<void> {
  const from = await sources();
  for (const file of [...Object.values(ENGINE_MODULES), ...Object.values(EXTRA_PACKS)]) {
    const target = join(out, file.from, file.path);
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(join(from[file.from], file.path), target);
  }
}

const described = (data: Uint8Array) => ({
  size: data.length,
  sha256: createHash("sha256").update(data).digest("hex"),
});

/**
 * Copies the build files into `out` as the content protocol lays them out (engine/<name>.wasm, files/<game path>), for
 * a page to fetch from beside it, and describes them as the join plan takes them (apps/web content/plan Builds).
 */
export async function publishBuildFiles(
  out: string,
): Promise<{ engine: Record<EngineModuleName, EngineModule>; files: ContentFile[] }> {
  const from = await sources();
  const engine = {} as Record<EngineModuleName, EngineModule>;
  for (const [name, file] of Object.entries(ENGINE_MODULES) as [EngineModuleName, BuildFile][]) {
    const data = readFileSync(join(from[file.from], file.path));
    mkdirSync(join(out, "engine"), { recursive: true });
    copyFileSync(join(from[file.from], file.path), join(out, "engine", `${name}.wasm`));
    engine[name] = described(data);
  }
  const files: ContentFile[] = [];
  for (const [path, file] of Object.entries(EXTRA_PACKS)) {
    const data = readFileSync(join(from[file.from], file.path));
    const target = join(out, "files", path);
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(join(from[file.from], file.path), target);
    files.push({ path, ...described(data) });
  }
  return { engine, files };
}
