import type { Metadata } from "next";
import { ComingSoon } from "@/components/Window";

export const metadata: Metadata = { title: "Leaderboards" };

export default function Page() {
  return (
    <ComingSoon title="Leaderboards">
      Top players and top clans, all time and this month, from every round played on Outpost servers.
    </ComingSoon>
  );
}
