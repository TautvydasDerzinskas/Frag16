import type { Metadata } from "next";
import { ComingSoon } from "@/components/Window";

export const metadata: Metadata = { title: "Friends" };

export default function Page() {
  return (
    <ComingSoon title="Friends">Add friends, see who is online and join the server they are playing on.</ComingSoon>
  );
}
