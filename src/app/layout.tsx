import type { Metadata, Viewport } from "next";
import { Cinzel, Inter, JetBrains_Mono } from "next/font/google";
import { SiteHeader } from "@/components/layout/site-header";
import { ThemeScript } from "@/components/theme/theme-script";
import { env } from "@/lib/env";
import { DEFAULT_THEME } from "@/lib/theme";
import "./globals.css";

const sans = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const display = Cinzel({
  subsets: ["latin"],
  variable: "--font-display",
  display: "swap",
  weight: ["500", "600", "700", "800"],
});

const mono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(env.NEXT_PUBLIC_APP_URL),
  title: {
    default: `${env.NEXT_PUBLIC_APP_NAME} — ZVZ Death Regear`,
    template: `%s • ${env.NEXT_PUBLIC_APP_NAME}`,
  },
  description: "One Class",
  openGraph: {
    title: env.NEXT_PUBLIC_APP_NAME,
    description: "One Class",
    siteName: "One Class",
  },
  twitter: {
    card: "summary",
    title: env.NEXT_PUBLIC_APP_NAME,
    description: "One Class",
  },
  applicationName: env.NEXT_PUBLIC_APP_NAME,
  icons: {
    icon: [{ url: "/images/oc-logo-icon.png", type: "image/png", sizes: "192x192" }],
    apple: [{ url: "/images/oc-logo-icon.png", type: "image/png" }],
  },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#0f0d0a",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${sans.variable} ${display.variable} ${mono.variable} ${DEFAULT_THEME}`}
      suppressHydrationWarning
    >
      <head>
        <ThemeScript />
      </head>
      <body className="flex min-h-dvh flex-col font-sans">
        <SiteHeader />
        <main className="flex-1">{children}</main>
      </body>
    </html>
  );
}
