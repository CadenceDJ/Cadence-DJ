import type { MetadataRoute } from "next";
import { siteConfig } from "@/lib/site-config";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/account/*",
        "/admin/*",
        "/api/*",
        "/checkout/*",
        "/login",
        "/signup",
        "/forgot-password",
        "/reset-password",
        "/unsubscribe",
      ],
    },
    sitemap: `${siteConfig.url}/sitemap.xml`,
  };
}
