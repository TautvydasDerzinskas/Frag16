import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { HudPreview } from "@/components/game/overlay/HudPreview";
import { isMoment } from "@/lib/game/match/preview";

export const metadata: Metadata = { title: "HUD preview", robots: { index: false, follow: false } };

/** Development only: the in-game HUD in each moment of a match, without a game running (?moment=first and so on). */
export default async function HudPreviewPage({ searchParams }: { searchParams: Promise<{ moment?: string }> }) {
  if (process.env.NODE_ENV === "production") notFound();
  const { moment } = await searchParams;
  const content = process.env.NEXT_PUBLIC_DEV_CONTENT_URL ?? "http://127.0.0.1:4100";
  return <HudPreview initial={isMoment(moment) ? moment : "countdown"} content={content} />;
}
