import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { RegisterForm } from "@/components/AuthForms";
import { Window } from "@/components/Window";
import { safeNext } from "@/lib/request";
import { getSession } from "@/lib/session";

export const metadata: Metadata = { title: "Create account", robots: { index: false } };

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next);
  if (await getSession()) redirect(next);
  return (
    <Window title="Create account">
      <RegisterForm next={next} />
      <p className="muted" style={{ margin: 0 }}>
        Already have an account? <Link href={`/login?next=${encodeURIComponent(next)}`}>Log in</Link>.
      </p>
    </Window>
  );
}
