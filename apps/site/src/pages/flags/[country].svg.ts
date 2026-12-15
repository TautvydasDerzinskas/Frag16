// Serve only the flags the registry can use. Each browser downloads just the countries on its list.
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import countries from "flag-icons/country.json";

const resolve = createRequire(import.meta.url).resolve;
const license = await readFile(resolve("flag-icons/LICENSE"), "utf8");

export function getStaticPaths() {
  return countries
    .filter(({ iso, code }) => iso || code === "xk")
    .map(({ code, flag_4x3 }) => ({ params: { country: code }, props: { file: flag_4x3 } }));
}

export async function GET({ props }: { props: { file: string } }) {
  const svg = await readFile(resolve(`flag-icons/${props.file}`), "utf8");
  return new Response(`${svg}\n<!-- ${license} -->`, { headers: { "Content-Type": "image/svg+xml" } });
}
