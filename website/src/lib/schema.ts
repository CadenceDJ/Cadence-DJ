import { siteConfig } from "./site-config";

export const CONTACT_EMAIL = "hello@cadencedj.com";

/* ═══════════════════════════════════════════════════════
   JSON-LD Schema Generators
   Structured data for search engines (Google, Bing, etc.)
   ═══════════════════════════════════════════════════════ */

/** Organization schema — brand identity for knowledge panels */
export function organizationSchema() {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: siteConfig.name,
    url: siteConfig.url,
    logo: `${siteConfig.url}/logo.png`,
    description: siteConfig.description,
    sameAs: [] as string[],
  };
}

/** SoftwareApplication schema — rich results for app searches */
export function softwareApplicationSchema() {
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: siteConfig.name,
    operatingSystem: "macOS",
    applicationCategory: "MusicApplication",
    description: siteConfig.description,
    url: siteConfig.url,
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "USD",
      description: "Free tier with core library browsing and health checks",
    },
  };
}

/** WebSite schema — sitelinks search box in SERPs */
export function websiteSchema() {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: siteConfig.name,
    url: siteConfig.url,
    potentialAction: {
      "@type": "SearchAction",
      target: {
        "@type": "EntryPoint",
        urlTemplate: `${siteConfig.url}/guides?q={search_term_string}`,
      },
      "query-input": "required name=search_term_string",
    },
  };
}

/** FAQPage schema — expandable FAQ rich results */
export function faqSchema(items: { q: string; a: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((item) => ({
      "@type": "Question",
      name: item.q,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.a,
      },
    })),
  };
}
