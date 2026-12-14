import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { HudPreview } from "@/components/game/overlay/HudPreview";
import { isMoment, isPicture } from "@/lib/game/match/preview";

export const metadata: Metadata = { title: "HUD preview", robots: { index: false, follow: false } };

/**
 * Development only: the in-game HUD in each moment of a match, without a game running (?moment=first and so on), on
 * a screen's size (?picture=fullHd, lib/game/match/preview PICTURES).
 */
export default async function HudPreviewPage({
  searchParams,
}: {
  searchParams: Promise<{ moment?: string; picture?: string }>;
}) {
  if (process.env.NODE_ENV === "production") notFound();
  const { moment, picture } = await searchParams;
  const content = process.env.NEXT_PUBLIC_DEV_CONTENT_URL ?? "http://127.0.0.1:4100";
  return (
    <HudPreview
      initial={isMoment(moment) ? moment : "countdown"}
      content={content}
      picture={isPicture(picture) ? picture : "fit"}
    />
  );
}
