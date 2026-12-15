import { REPO, TABS } from "./site";

/** Google reads the site name from the homepage. Other pages describe their place in the navigation. */
export function searchData(canonical: URL, title: string) {
  const home = new URL("/", canonical).href;
  if (canonical.href === home) {
    return {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: "Frag16",
      alternateName: "frag16.com",
      url: home,
      publisher: {
        "@type": "Organization",
        name: "Frag16",
        url: home,
        logo: new URL("/icon-512x512.png", home).href,
        sameAs: [REPO],
      },
    };
  }

  const parents = TABS.filter((tab) => canonical.pathname.startsWith(tab.href) && canonical.pathname !== tab.href);
  const trail = [
    ...parents.map((tab) => ({ name: tab.label, item: new URL(tab.href, home).href })),
    { name: title, item: canonical.href },
  ];
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: trail.map((entry, index) => ({ "@type": "ListItem", position: index + 1, ...entry })),
  };
}

/** Keep content from a guide's title inside the JSON-LD script even if it contains an HTML end tag. */
export function jsonLd(data: ReturnType<typeof searchData>) {
  return JSON.stringify(data).replaceAll("<", "\\u003c");
}
