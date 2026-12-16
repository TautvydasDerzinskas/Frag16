import { guestNick, ReportedMode } from "@frag16/protocol";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GameScreen } from "@/components/game/GameScreen";
import { DEV_MAPS } from "@/lib/game/devMaps";

export const metadata: Metadata = { title: "Play (dev server)", robots: { index: false, follow: false } };

/**
 * Development only: the real game screen against the local dev game server (`npm run dev:server`), through
 * the dev bridge (`npm run dev:bridge`), with files from the dev content server (`npm run dev:content`).
 * Players get the same screen from Frag16 Server's play page (apps/play). Map pictures come from app/dev/maps.
 */
export default async function DevPlayPage({
  searchParams,
}: {
  searchParams: Promise<{ map?: string; mode?: string }>;
}) {
  if (process.env.NODE_ENV === "production") notFound();
  const { map, mode } = await searchParams;
  const content = process.env.NEXT_PUBLIC_DEV_CONTENT_URL ?? "http://127.0.0.1:4100";
  return (
    <GameScreen
      server={{
        id: "dev",
        mode: ReportedMode.parse(mode),
        name: "Frag16 Server dev server",
        map: map && /^[A-Za-z0-9_\-.]{1,32}$/.test(map) ? map : "de_dust2",
        players: 0,
        slots: 0,
        region: "This computer",
        amxx: true,
      }}
      name={guestNick()}
      contentBase={`${content}/content`}
      bridge={{ kind: "host", url: process.env.NEXT_PUBLIC_DEV_BRIDGE_URL ?? "http://127.0.0.1:4101" }}
      exit={{ href: "/", label: "Back to the dev pages" }}
      pictures={DEV_MAPS}
    />
  );
}
