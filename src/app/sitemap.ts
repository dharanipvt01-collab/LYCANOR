import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  const origin = process.env.APP_ORIGIN || "http://localhost:3000";
  const lastModified = new Date("2026-12-02");
  return [
    { url: `${origin}/`, lastModified, changeFrequency: "weekly", priority: 1 },
    { url: `${origin}/services`, lastModified, changeFrequency: "weekly", priority: 0.8 },
    { url: `${origin}/request-project`, lastModified, changeFrequency: "monthly", priority: 0.8 },
    { url: `${origin}/privacy`, lastModified, changeFrequency: "yearly", priority: 0.3 },
    { url: `${origin}/terms`, lastModified, changeFrequency: "yearly", priority: 0.3 }
  ];
}
