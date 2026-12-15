import { COUNTRY_PATH, CountryReply } from "@frag16/protocol";
import flags from "flag-icons/country.json";
import { z } from "zod";

/** Public Xash userinfo, unlike the private _oa and _pw. Only ever a display preference. */
export const COUNTRY_KEY = "f16cc";
export const COUNTRY_OPTIONS = flags
  .filter(({ iso, code }) => iso || code === "xk")
  .map(({ code, name, capital, continent }) => ({
    code: code.toUpperCase(),
    name,
    capital,
    continent,
  }))
  .sort((a, b) => a.name.localeCompare(b.name));
export const COUNTRIES = new Map(COUNTRY_OPTIONS.map(({ code, name }) => [code, name]));
export const FlagChoice = z.union([z.enum(["hidden", "auto"]), z.string().refine((code) => COUNTRIES.has(code))]);

export const COUNTRY_REGIONS = ["All", "Europe", "Americas", "Asia", "Africa", "Oceania"] as const;
export type CountryRegion = (typeof COUNTRY_REGIONS)[number];

const normalized = (value: string) =>
  value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

/** Filters the country list by continent and by name, code, or capital. */
export function filterCountryOptions(query: string, region: CountryRegion) {
  const search = normalized(query.trim());
  return COUNTRY_OPTIONS.filter((country) => {
    const matchesRegion =
      region === "All" ||
      (region === "Americas"
        ? country.continent === "North America" || country.continent === "South America"
        : country.continent === region);
    const matchesSearch =
      search === "" ||
      [country.name, country.code, country.capital ?? ""].some((value) => normalized(value).includes(search));
    return matchesRegion && matchesSearch;
  });
}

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
