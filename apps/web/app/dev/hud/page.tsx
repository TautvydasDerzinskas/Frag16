import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { HudPreview } from "@/components/game/overlay/HudPreview";
import { isMoment } from "@/lib/game/match/preview";

export const metadata: Metadata = { title: "HUD preview", robots: { index: false, follow: false } };

/** Development only: the in-game HUD in each moment of a match, without a game running (?moment=first and so on). */
export default async function HudPreviewPage({ searchParams }: { searchParams: Promise<{ moment?: string }> }) {
  if (process.env.NODE_ENV === "production") notFound();
  const { moment } = await searchParams;
  return <HudPreview initial={isMoment(moment) ? moment : "countdown"} />;
}
