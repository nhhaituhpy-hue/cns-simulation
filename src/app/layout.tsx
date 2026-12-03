import type { Metadata } from "next";
import { GeistMono } from "geist/font/mono";
import { AppShell } from "@/components/layout/app-shell";
import { ThemeRouteSync } from "@/components/layout/theme-route-sync";
import { getCurrentProfile } from "@/lib/auth/profile";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "THỰC HÀNH MÔ PHỎNG CNS",
    template: "%s | CNS Simulation",
  },
  description:
    "Công cụ xây dựng kịch bản và thực hành vận hành hệ thống CNS.",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const currentUser = await getCurrentProfile();

  return (
    <html
      lang="vi"
      data-theme="light"
      className={`${GeistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full">
        <link
          rel="preload"
          href="/fonts/google-sans-flex/google-sans-flex-vietnamese.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
        <link
          rel="preload"
          href="/fonts/google-sans-flex/google-sans-flex-latin.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
        <ThemeRouteSync />
        <AppShell currentUser={currentUser}>{children}</AppShell>
      </body>
    </html>
  );
}
