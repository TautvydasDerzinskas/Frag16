"use server";

import { eq, schema, sql, underLimit } from "@outpost/db";
import { checkNick, newId } from "@outpost/protocol";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { infra } from "@/lib/infra";
import { checkPassword, hashPassword } from "@/lib/password";
import { clientIp, safeNext } from "@/lib/request";
import { endSession, getSession, startSession } from "@/lib/session";

export type FormState = { error?: string; ok?: string; values?: Record<string, string> } | undefined;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const str = (f: FormData, k: string) => String(f.get(k) ?? "");

/** Postgres unique violation → which unique index it hit. */
function uniqueViolation(e: unknown): string | null {
  const err = ((e as { cause?: unknown })?.cause ?? e) as { code?: string; constraint?: string };
  return err?.code === "23505" ? (err.constraint ?? "unique") : null;
}

export async function register(_prev: FormState, form: FormData): Promise<FormState> {
  const email = str(form, "email").trim().toLowerCase();
  const nickRaw = str(form, "nick");
  const password = str(form, "password");
  const values = { email, nick: nickRaw };

  if (!EMAIL_RE.test(email) || email.length > 254) return { error: "Enter a valid email address.", values };
  const nick = checkNick(nickRaw);
  if (!nick.ok) return { error: `In-game name: ${nick.error}`, values };
  if (password.length < 8 || password.length > 200) return { error: "Password must be at least 8 characters.", values };
  if (!(await underLimit(infra().redis, "register", await clientIp(), 10, 3600))) {
    return { error: "Too many sign-ups from this network. Try again later.", values };
  }

  const id = newId("usr");
  try {
    await infra()
      .db.insert(schema.accounts)
      .values({ id, email, nick: nick.nick, passwordHash: await hashPassword(password) });
  } catch (e) {
    const hit = uniqueViolation(e);
    if (hit === "accounts_email_lower") return { error: "That email already has an account. Log in instead.", values };
    if (hit === "accounts_nick_lower") return { error: "That in-game name is taken.", values };
    throw e;
  }
  await startSession(id, (await headers()).get("user-agent"));
  redirect(safeNext(form.get("next")));
}

export async function login(_prev: FormState, form: FormData): Promise<FormState> {
  const email = str(form, "email").trim().toLowerCase();
  const password = str(form, "password");
  const values = { email };
  const { redis, db } = infra();
  const ipOk = await underLimit(redis, "login-ip", await clientIp(), 30, 600);
  const emailOk = await underLimit(redis, "login-email", email || "-", 8, 600);
  if (!ipOk || !emailOk) return { error: "Too many attempts. Wait a few minutes and try again.", values };

  const [acc] = await db
    .select({ id: schema.accounts.id, hash: schema.accounts.passwordHash })
    .from(schema.accounts)
    .where(eq(sql`lower(${schema.accounts.email})`, email))
    .limit(1);
  if (!(await checkPassword(acc?.hash ?? null, password)) || !acc) return { error: "Wrong email or password.", values };

  await startSession(acc.id, (await headers()).get("user-agent"));
  redirect(safeNext(form.get("next")));
}

export async function logout(): Promise<void> {
  await endSession();
  redirect("/");
}

export async function setNick(_prev: FormState, form: FormData): Promise<FormState> {
  const session = await getSession();
  if (!session) redirect("/login?next=/account");
  const nick = checkNick(str(form, "nick"));
  if (!nick.ok) return { error: nick.error, values: { nick: str(form, "nick") } };
  if (nick.nick === session.account.nick) return { ok: "That is already your name." };
  try {
    await infra()
      .db.update(schema.accounts)
      .set({ nick: nick.nick, nickChangedAt: new Date() })
      .where(eq(schema.accounts.id, session.account.id));
  } catch (e) {
    if (uniqueViolation(e) === "accounts_nick_lower")
      return { error: "That in-game name is taken.", values: { nick: nick.nick } };
    throw e;
  }
  revalidatePath("/", "layout");
  return { ok: `Saved. You will join games as ${nick.nick}.` };
}
