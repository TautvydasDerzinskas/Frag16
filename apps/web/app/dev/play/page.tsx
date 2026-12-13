import { guestNick } from "@frag16/protocol";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GameScreen } from "@/components/game/GameScreen";
import { getSession } from "@/lib/session";

export const metadata: Metadata = { title: "Play (dev server)", robots: { index: false, follow: false } };

/**
 * Development only: the real game screen against the local dev game server (`npm run dev:server`), through
 * the dev bridge (`npm run dev:bridge`), with files from the dev content server (`npm run dev:content`).
 * Hosted servers get the same screen at /play/<id> once Frag16 Server runs the WebRTC bridge.
 */
export default async function DevPlayPage({ searchParams }: { searchParams: Promise<{ map?: string }> }) {
  if (process.env.NODE_ENV === "production") notFound();
  const [{ map }, session] = await Promise.all([searchParams, getSession()]);
  const content = process.env.NEXT_PUBLIC_DEV_CONTENT_URL ?? "http://127.0.0.1:4100";
  return (
    <GameScreen
      server={{
        id: "dev",
        name: "Frag16 Server dev server",
        map: map && /^[A-Za-z0-9_\-.]{1,32}$/.test(map) ? map : "de_dust2",
        players: 0,
        slots: 0,
        region: "This computer",
        amxx: true,
      }}
      name={session?.account.nick ?? guestNick()}
      guest={!session}
      loginHref="/login?next=/dev/play"
      contentBase={`${content}/content`}
      bridge={{ kind: "dev", url: process.env.NEXT_PUBLIC_DEV_BRIDGE_URL ?? "ws://127.0.0.1:4101" }}
      exit={{ href: "/", label: "Back to servers" }}
    />
  );
}
