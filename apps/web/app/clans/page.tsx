import type { Metadata } from "next";
import { ComingSoon } from "@/components/Window";

export const metadata: Metadata = { title: "Clans" };

export default function Page() {
  return (
    <ComingSoon title="Clans">
      Create a clan, join public ones or accept invites. Up to 50 members, with founder and admin roles and a private
      clan chat room.
    </ComingSoon>
  );
}
