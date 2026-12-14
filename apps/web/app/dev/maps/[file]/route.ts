import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { devMapFileType } from "@/lib/game/devMaps";

// next dev runs in apps/web.
const FOLDER = join(process.cwd(), "..", "site", "public", "maps");

/** Development only: a map picture for the dev pages (lib/game/devMaps), from frag16.com's folder. */
export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }): Promise<Response> {
  if (process.env.NODE_ENV === "production") return new Response(null, { status: 404 });
  const { file } = await params;
  const type = devMapFileType(file);
  if (!type) return new Response(null, { status: 404 });
  try {
    const body = new Uint8Array(await readFile(join(FOLDER, file)));
    return new Response(body, { headers: { "Content-Type": type, "Cache-Control": "no-cache" } });
  } catch {
    return new Response(null, { status: 404 });
  }
}
