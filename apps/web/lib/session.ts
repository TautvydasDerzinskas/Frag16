import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, schema } from "@outpost/db";
import { cookies } from "next/headers";
import { cache } from "react";
import { infra } from "./infra";

export const SESSION_COOKIE = "op_session";
const TTL_DAYS = 30;

export type Session = { id: string; account: { id: string; nick: string; email: string } };

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** The signed-in account for this request, or null. Cached per request. */
export const getSession = cache(async (): Promise<Session | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token || token.length > 100) return null;
  const id = hashToken(token);
  const { db } = infra();
  const [row] = await db
    .select({ id: schema.accounts.id, nick: schema.accounts.nick, email: schema.accounts.email })
    .from(schema.sessions)
    .innerJoin(schema.accounts, eq(schema.accounts.id, schema.sessions.accountId))
    .where(and(eq(schema.sessions.id, id), gt(schema.sessions.expiresAt, new Date())))
    .limit(1);
  return row ? { id, account: row } : null;
});

/** Creates a session row (only the token's hash is stored) and sets the cookie. Server actions only. */
export async function startSession(accountId: string, userAgent: string | null): Promise<void> {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + TTL_DAYS * 86_400_000);
  await infra()
    .db.insert(schema.sessions)
    .values({ id: hashToken(token), accountId, expiresAt, userAgent: userAgent?.slice(0, 200) ?? null });
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
}

export async function endSession(): Promise<void> {
  const s = await getSession();
  if (s) await infra().db.delete(schema.sessions).where(eq(schema.sessions.id, s.id));
  (await cookies()).delete(SESSION_COOKIE);
}
