// The sitemap search engines read: every page, built with the site.
import type { APIRoute } from "astro";
import { getCollection } from "astro:content";

export const GET: APIRoute = async ({ site }) => {
  const docs = await getCollection("docs");
  const paths = ["/", "/servers/", "/host/", "/downloads/", "/docs/", ...docs.map((doc) => `/docs/${doc.id}/`)];
  const urls = paths.map((path) => `<url><loc>${new URL(path, site).href}</loc></url>`).join("");
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>\n`,
    { headers: { "content-type": "application/xml" } },
  );
};
