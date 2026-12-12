import type { Metadata } from "next";
import { ComingSoon } from "@/components/Window";

export const metadata: Metadata = { title: "Chat" };

export default function Page() {
  return <ComingSoon title="Chat">Public and private chat rooms, plus a room for your clan.</ComingSoon>;
}
