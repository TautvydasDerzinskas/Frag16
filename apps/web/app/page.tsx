import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LogoIcon } from "@/components/Icons";
import css from "./page.module.scss";

export const metadata: Metadata = { title: "Development pages" };

const PAGES = [
  {
    href: "/dev/play",
    name: "Play",
    about: "The game screen against the local dev game server, through the dev bridge and content server.",
  },
  {
    href: "/dev/hud",
    name: "HUD preview",
    about: "The in-game HUD in each moment of a match, without a game running.",
  },
  {
    href: "/dev/engine",
    name: "Engine",
    about: "The engine alone on a local map, listing every file it opens (for the pack builder).",
  },
] as const;

/** Development only: the pages for working on the web client (`npm run dev:web`). */
export default function DevIndexPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <main className={css.index}>
      <section className={`win raised ${css.window}`} aria-labelledby="dev-pages">
        <h1 className="win-title" id="dev-pages">
          <LogoIcon />
          Frag16 web client
        </h1>
        <div className="win-body">
          <ul className={css.pages}>
            {PAGES.map((page) => (
              <li key={page.href}>
                <Link className="btn" href={page.href}>
                  {page.name}
                </Link>
                <span>{page.about}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </main>
  );
}
