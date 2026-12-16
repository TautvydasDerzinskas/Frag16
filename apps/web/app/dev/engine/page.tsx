import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EngineSpike } from "@/components/EngineSpike";

export const metadata: Metadata = { title: "Engine spike", robots: { index: false, follow: false } };

export default async function EngineSpikePage({
  searchParams,
}: {
  searchParams: Promise<{
    map?: string;
    files?: string;
    trace?: string;
    nomap?: string;
    delay?: string;
    connect?: string;
  }>;
}) {
  if (process.env.NODE_ENV === "production") notFound();
  const { map, files, trace, nomap, delay, connect } = await searchParams;
  const safeMap = map && /^[a-z0-9_]{1,32}$/i.test(map) ? map : "de_dust2";
  return (
    <EngineSpike
      base={process.env.NEXT_PUBLIC_DEV_CONTENT_URL ?? "http://127.0.0.1:4100"}
      map={safeMap}
      noFiles={files === "none"}
      noTrace={trace === "0"}
      noMap={nomap === "1"}
      mapDelayMs={Math.min(Number(delay) || 0, 30000)}
      bridge={connect === "1" ? (process.env.NEXT_PUBLIC_DEV_BRIDGE_URL ?? "http://127.0.0.1:4101") : undefined}
    />
  );
}
