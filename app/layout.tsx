import type { Metadata } from "next";
import { headers } from "next/headers";
import "./globals.css";
export const metadata: Metadata = {
  title: "Veloquid",
  description: "Your accounts, spending and plans",
  icons: { icon: "/assets/veloquid.svg" },
};
export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await headers();
  return (
    <html lang="en-GB">
      <body>{children}</body>
    </html>
  );
}
