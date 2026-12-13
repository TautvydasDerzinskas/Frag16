import type { Metadata, Viewport } from "next";
import { Courier_Prime } from "next/font/google";
import Link from "next/link";
import type { ReactNode } from "react";
import { logout } from "@/actions/auth";
import { Dock } from "@/components/Dock";
import { ChevIcon, LogoIcon } from "@/components/Icons";
import { Tabs } from "@/components/Tabs";
import { getSnapshot } from "@/lib/servers";
import { getSession } from "@/lib/session";
import "./globals.scss";

export const metadata: Metadata = {
  title: { default: "Frag16: play Counter-Strike 1.6 in your browser", template: "%s · Frag16" },
  description:
    "Browse community Counter-Strike 1.6 servers and join them from your browser. No download. Clans, friends, chat and leaderboards.",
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

const nf = new Intl.NumberFormat("en");

export default async function RootLayout({ children }: { children: ReactNode }) {
  const [session, snapshot] = await Promise.all([getSession(), getSnapshot()]);
  const nick = session?.account.nick;

  return (
    <html lang="en" className={courierPrime.variable}>
      <body>
        <div className="app">
          <header className="titlebar">
            <Link href="/" className="logo">
              <LogoIcon />
              <span>
                FRAG<b>16</b>
              </span>
            </Link>
            <span className="sp" />
            {session ? (
              <details className="menu">
                <summary>
                  <span className="av sunken" aria-hidden="true">
                    {nick!.replace(/[^A-Za-z0-9]/g, "").slice(0, 2) || "?"}
                    <i className="st" />
                  </span>
                  <span>{nick}</span>
                  <ChevIcon />
                </summary>
                <div className="menu-body raised">
                  <Link href="/account">Account &amp; in-game name</Link>
                  <hr />
                  <form action={logout}>
                    <button type="submit">Log out</button>
                  </form>
                </div>
              </details>
            ) : (
              <span style={{ display: "flex", gap: 6 }}>
                <Link className="btn" href="/login">
                  Log in
                </Link>
                <Link className="btn primary" href="/register">
                  Create account
                </Link>
              </span>
            )}
          </header>
          <Tabs />
          <div className="frame raised">
            <main className="main">{children}</main>
            <Dock session={session} />
          </div>
          <footer className="statusbar">
            <span className="sunken">{nf.format(snapshot.totals.servers)} servers</span>
            <span className="sunken">{nf.format(snapshot.totals.players)} players</span>
            <span className="sunken grow">{session ? `Logged in as ${nick}` : "Playing as a guest"}</span>
            <span className="sunken opt">Pinned servers stay on top</span>
          </footer>
        </div>
      </body>
    </html>
  );
}
