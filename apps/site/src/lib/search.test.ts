import { describe, expect, it } from "vitest";
import { jsonLd, searchData } from "./search";

const home = new URL("https://frag16.com/");

describe("search metadata", () => {
  it("identifies the site and gives the publisher a crawlable logo on the homepage", () => {
    expect(searchData(home, "Home")).toMatchObject({
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: "Frag16",
      url: home.href,
      publisher: { "@type": "Organization", logo: "https://frag16.com/icon-512x512.png" },
    });
  });

  it("uses the current section once and includes it as a parent for individual guides", () => {
    const docs = new URL("/docs/", home);
    const guide = new URL("admins/", docs);
    const first = { "@type": "ListItem", position: 1, name: "Home", item: home.href };
    const second = { "@type": "ListItem", position: 2, name: "Docs", item: docs.href };
    expect(searchData(docs, "Docs").itemListElement).toEqual([first, second]);
    expect(searchData(guide, "Admins")).toMatchObject({
      "@type": "BreadcrumbList",
      itemListElement: [first, second, { position: 3, name: "Admins", item: guide.href }],
    });
  });

  it("preserves titles without letting them close the script element", () => {
    const data = searchData(new URL("/docs/example/", home), "Example </script> & <b>");
    const text = jsonLd(data);
    expect(text).not.toContain("<");
    expect(JSON.parse(text)).toEqual(data);
  });
});
