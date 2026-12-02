import type { Metadata } from "next";
import { headers } from "next/headers";
import "./globals.css";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.APP_ORIGIN || "http://localhost:3000"),
  title: {
    default: "LYCANOR | Learn. Prove. Work. Grow.",
    template: "%s | LYCANOR"
  },
  description:
    "Lycanor is an agency-first platform where students build verified skills and deliver staff-scoped client projects under mentor review.",
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "32x32" },
      { url: "/icon.svg", type: "image/svg+xml" }
    ],
    apple: "/apple-icon.png"
  },
  openGraph: {
    title: "LYCANOR | Learn. Prove. Work. Grow.",
    description:
      "Agency-first learning and project delivery platform for students and companies.",
    type: "website",
    siteName: "LYCANOR"
  }
};

export default async function RootLayout({
  children
}: Readonly<{ children: React.ReactNode }>) {
  // Reading x-nonce forces dynamic rendering so CSP script nonces match Next.js hydration scripts
  const requestHeaders = await headers();
  const nonce = requestHeaders.get("x-nonce") ?? undefined;
  void nonce;

  return (
    <html lang="en">
      <body className="min-h-screen flex flex-col">
        <SiteHeader />
        <div className="flex-1">{children}</div>
        <SiteFooter />
      </body>
    </html>
  );
}
