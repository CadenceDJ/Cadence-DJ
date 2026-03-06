import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/account/*", "/admin/*", "/api/*"],
    },
    sitemap: "https://cadencedj.com/sitemap.xml",
  };
}
