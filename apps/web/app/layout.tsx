import type { Metadata, Viewport } from "next";
import { Courier_Prime } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.scss";

export const metadata: Metadata = {
  title: { default: "Frag16 web client", template: "%s · Frag16" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#3e4637", width: "device-width", initialScale: 1 };

// Map names and the game screen's map title use Courier New. Windows, macOS and iOS ship it;
// this free lookalike covers Android and Linux. Not preloaded: browsers only download it when
// Courier New is missing.
const courierPrime = Courier_Prime({
  weight: ["400", "700"],
  subsets: ["latin"],
  variable: "--font-courier-prime",
  preload: false,
  adjustFontFallback: false,
  fallback: ["Courier", "monospace"],
});

/** The web client's development pages. Players get the game screen from Frag16 Server's play page (apps/play). */
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={courierPrime.variable}>
      <body>{children}</body>
    </html>
  );
}
