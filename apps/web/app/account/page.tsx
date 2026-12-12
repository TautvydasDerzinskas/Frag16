import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { logout } from "@/actions/auth";
import { NickForm } from "@/components/AuthForms";
import { Window } from "@/components/Window";
import { getSession } from "@/lib/session";

export const metadata: Metadata = { title: "Account", robots: { index: false } };

export default async function AccountPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/account");
  return (
    <Window title="Account">
      <dl className="kv">
        <dt>Email</dt>
        <dd>{session.account.email}</dd>
        <dt>Playing as</dt>
        <dd>{session.account.nick}</dd>
      </dl>
      <NickForm current={session.account.nick} />
      <form action={logout} className="form">
        <div className="row" style={{ justifyContent: "flex-start" }}>
          <button className="btn">Log out</button>
        </div>
      </form>
    </Window>
  );
}
