import type { Metadata } from "next";
import { siteConfig, features, faqs } from "@/lib/site-config";
import { faqSchema } from "@/lib/schema";
import HomeClient from "@/components/HomeClient";

export const metadata: Metadata = {
  title:
    "Cadence — Your Music Library, Perfected. | DJ Library Management Tool",
  description: siteConfig.description,
  alternates: {
    canonical: "https://cadencedj.com",
  },
  openGraph: {
    title: "Cadence — DJ Library Manager",
    description:
      "Your music. Your rules. Manage your rekordbox and Serato libraries in one place.",
    url: "https://cadencedj.com",
  },
};

/** Features NOT already showcased in the hero sections */
const secondaryFeatures = features.filter(
  (f) => !["consolidation", "unified-view", "duplicates"].includes(f.slug)
);

export default function Home() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(faqSchema([...faqs])),
        }}
      />
      <HomeClient secondaryFeatures={secondaryFeatures} faqs={faqs} />
    </>
  );
}
