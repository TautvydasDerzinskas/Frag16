const regions = new Intl.DisplayNames("en", { type: "region", fallback: "none" });
// Use the English place name as it reads after "hosted in".
const withArticle = new Set([
  "AE",
  "BS",
  "CD",
  "CF",
  "DO",
  "FK",
  "GB",
  "GM",
  "IO",
  "MH",
  "MV",
  "NL",
  "PH",
  "SC",
  "US",
  "VG",
  "VI",
]);

/** The registry omits unknown locations. Keep unexpected codes and paths out of the image URL too. */
export function hostingCountry(code: string | null) {
  if (!code || !/^[a-z]{2}$/i.test(code)) return null;
  const region = code.toUpperCase();
  if (region === "XX" || region === "ZZ") return null;
  const name = regions.of(region);
  if (!name) return null;
  return { name: withArticle.has(region) ? `the ${name}` : name, src: `/flags/${region.toLowerCase()}.svg` };
}
