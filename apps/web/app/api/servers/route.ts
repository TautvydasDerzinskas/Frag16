import { getSnapshotRaw } from "@/lib/servers";

/**
 * The public server list. The worker pre-builds it every 2 s, so this is one Redis GET.
 * A CDN in front can absorb polling with the s-maxage below.
 */
export async function GET() {
  return new Response(await getSnapshotRaw(), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "public, max-age=0, s-maxage=2, stale-while-revalidate=10",
    },
  });
}
