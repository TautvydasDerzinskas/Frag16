import { COUNTRY_PATH, CountryReply } from "@frag16/protocol";
import flags from "flag-icons/country.json";
import { z } from "zod";

/** Public Xash userinfo, unlike the private _oa and _pw. Only ever a display preference. */
export const COUNTRY_KEY = "f16cc";
export const COUNTRIES = new Map(
  flags.filter(({ iso, code }) => iso || code === "xk").map(({ code, name }) => [code.toUpperCase(), name]),
);
export const FlagChoice = z.union([z.enum(["hidden", "auto"]), z.string().refine((code) => COUNTRIES.has(code))]);

/** The desktop renderer asks its own app scheme. Web players can also join from a self-hosted origin. */
export async function detectCountry(): Promise<string | null> {
  const url = location.protocol === "app:" ? COUNTRY_PATH : `https://frag16.com${COUNTRY_PATH}`;
  const reply = await fetch(url, {
    credentials: "omit",
    referrerPolicy: "no-referrer",
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(1500),
  });
  return reply.ok ? CountryReply.parse(await reply.json()).country : null;
}

/** Always clear a previous profile's flag on a hidden, unknown or failed lookup. */
export async function flagCommand(choice: string, detect: () => Promise<string | null>): Promise<string> {
  const country = choice === "auto" ? await detect().catch(() => null) : choice;
  return `setinfo ${COUNTRY_KEY} "${country && COUNTRIES.has(country) ? country : ""}"`;
}
