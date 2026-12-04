import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { THEME_COOKIE, parseTheme, themeClass } from "@/lib/ui/theme";
import "./globals.css";
export const metadata: Metadata = {
  title: "Veloquid",
  description: "Your accounts, spending and plans",
  icons: { icon: "/assets/veloquid.svg" },
};
export default async function RootLayout({ children }: { children: React.ReactNode }) {
  await headers();
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <html lang="en-GB" className={themeClass(theme) || undefined} data-theme-preference={theme}>
      <body>{children}</body>
    </html>
  );
}
