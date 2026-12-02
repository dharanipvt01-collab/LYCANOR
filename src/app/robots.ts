import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const origin = process.env.APP_ORIGIN || "http://localhost:3000";
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/services", "/request-project", "/privacy", "/terms"],
        disallow: ["/api/", "/ops", "/reviewer", "/settings/", "/home", "/post", "/profile", "/projects", "/lyca"]
      }
    ],
    sitemap: `${origin}/sitemap.xml`
  };
}
