import "server-only";
import { headers } from "next/headers";

/** Client IP for rate limits. Behind a proxy set TRUST_PROXY=1 so X-Forwarded-For is used. */
export async function clientIp(): Promise<string> {
  const h = await headers();
  if (process.env.TRUST_PROXY === "1") return h.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  return h.get("x-real-ip") ?? "local";
}

/** Only same-site relative paths, so ?next= cannot send people elsewhere. */
export function safeNext(value: FormDataEntryValue | string | null | undefined): string {
  const v = typeof value === "string" ? value : "";
  return v.startsWith("/") && !v.startsWith("//") && !v.startsWith("/\\") ? v : "/";
}
