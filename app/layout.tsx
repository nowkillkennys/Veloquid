import type { Metadata, Viewport } from "next";
import { cookies, headers } from "next/headers";
import { THEME_COOKIE, parseTheme, themeClass } from "@/lib/ui/theme";
import localFont from "next/font/local";
import "./globals.css";
// Bricolage Grotesque (SIL OFL 1.1, public/fonts/BricolageGrotesque-OFL.txt), self-hosted: the
// Docker build runs without network, so next/font/google cannot fetch it.
const sans = localFont({ src: "../public/fonts/BricolageGrotesque-latin.woff2", weight: "200 800", style: "normal", display: "swap", variable: "--font-bricolage", fallback: ["system-ui", "sans-serif"] });
export const metadata: Metadata = {
  title: "Veloquid",
  description: "Your accounts, spending and plans",
  icons: { icon: "/assets/veloquid.svg", apple: "/icons/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: "Veloquid", statusBarStyle: "black-translucent" },
  other: { "apple-mobile-web-app-capable": "yes", "mobile-web-app-capable": "yes" },
};
export const viewport: Viewport = { themeColor: "#151a2e", viewportFit: "cover" };
export default async function RootLayout({ children }: { children: React.ReactNode }) {
  await headers();
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <html lang="en-GB" className={[themeClass(theme), sans.variable].filter(Boolean).join(" ")} data-theme-preference={theme}>
      <head>
        {/* use-credentials: the manifest must load through Cloudflare Access, which authenticates by cookie. */}
        <link rel="manifest" href="/manifest.webmanifest" crossOrigin="use-credentials" />
      </head>
      <body>{children}</body>
    </html>
  );
}
