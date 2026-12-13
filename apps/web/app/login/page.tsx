import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/AuthForms";
import { Window } from "@/components/Window";
import { safeNext } from "@/lib/request";
import { getSession } from "@/lib/session";

export const metadata: Metadata = { title: "Log in", robots: { index: false } };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next);
  if (await getSession()) redirect(next);
  return (
    <Window title="Log in">
      <LoginForm next={next} />
      <p className="muted" style={{ margin: 0 }}>
        No account? <Link href={`/register?next=${encodeURIComponent(next)}`}>Create one</Link>. You can also play as a
        guest.
      </p>
    </Window>
  );
}
