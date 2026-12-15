import type { APIRoute } from "astro";
import { iconPng } from "../build/icons";

export function getStaticPaths() {
  const sizes = { "favicon-96x96": 96, "apple-touch-icon": 180, "icon-192x192": 192, "icon-512x512": 512 };
  return Object.entries(sizes).map(([icon, size]) => ({ params: { icon }, props: { size } }));
}

export const GET: APIRoute<{ size: number }> = async ({ props }) =>
  new Response(new Uint8Array(await iconPng(props.size)), { headers: { "Content-Type": "image/png" } });
