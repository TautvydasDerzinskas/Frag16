// The game modes' icons, as frag16.com's server list draws them (apps/site ModeIcons.astro): on a 16-pixel grid in
// the theme's colours.
import type { ListedMode } from "@frag16/protocol";
import type { ReactNode } from "react";

const crisp = { shapeRendering: "crispEdges" } as const;

const PATHS: Record<ListedMode, ReactNode> = {
  classic: (
    <>
      <path fill="var(--team-t)" d="M8 1.5H2.5v6.2c0 3.1 2.2 5.4 5.5 6.8z" />
      <path fill="var(--team-ct)" d="M8 1.5h5.5v6.2c0 3.1-2.2 5.4-5.5 6.8z" />
      <path fill="var(--on-accent)" opacity=".45" d="M7.6 1.5h.8v13h-.8z" />
    </>
  ),
  zombie: (
    <g style={crisp}>
      <path fill="var(--zombie)" d="M3 4h2v5H3zM6 2h2v7H6zM9 3h2v6H9zM12 6h2v2h-1v2h-1zM3 8h9v3H3zM5 11h6v2H5z" />
      <path fill="var(--on-accent)" opacity=".3" d="M3 8h1v3H3zM6 8h1v1H6zM9 8h1v1H9z" />
      <path fill="var(--team-t)" opacity=".55" d="M1 13h14v2H1z" />
    </g>
  ),
  war3: (
    <g style={crisp}>
      <path fill="var(--war3)" d="M7 1h2v1h1v8H6V2h1zM3 10h10v2H3zM7 12h2v2H7zM6 14h4v1H6z" />
      <path fill="var(--bright)" opacity=".6" d="M8 2h1v8H8z" />
      <path fill="var(--on-accent)" opacity=".3" d="M3 11h10v1H3z" />
      <path fill="var(--accent-text)" d="M13 1h1v1h-1zM12 2h3v1h-3zM13 3h1v1h-1z" />
    </g>
  ),
  csdm: (
    <g style={crisp}>
      <path
        fill="var(--bad)"
        d="M5 1h6v1H5zM3 2h2v1H3zM11 2h2v1h-2zM2 3h1v2H2zM13 3h1v2h-1zM1 5h1v6H1zM14 5h1v6h-1zM2 11h1v2H2zM13 11h1v2h-1zM3 13h2v1H3zM11 13h2v1h-2zM5 14h6v1H5z"
      />
      <path fill="var(--text-2)" d="M7 3h2v3H7zM7 10h2v3H7zM3 7h3v2H3zM10 7h3v2h-3z" />
      <path fill="var(--bright)" d="M7 7h2v2H7z" />
    </g>
  ),
  gungame: (
    <g style={crisp}>
      <path fill="var(--good)" d="M1 12h4v3H1zM5 9h4v6H5zM9 6h3v9H9z" />
      <path fill="var(--on-accent)" opacity=".3" d="M1 14h11v1H1z" />
      <path fill="var(--accent-text)" d="M12 3h3v12h-3z" />
      <path fill="var(--bright)" opacity=".6" d="M12 3h3v1h-3z" />
    </g>
  ),
  unknown: (
    <g style={crisp}>
      <path fill="none" stroke="var(--dim)" strokeDasharray="2 2" d="M1.5 1.5h13v13h-13z" />
      <path fill="var(--text-2)" d="M6 3h4v1H6zM5 4h1v2H5zM10 4h1v3h-1zM9 7h1v1H9zM7 8h2v2H7zM7 11h2v2H7z" />
    </g>
  ),
};

export function ModeIcon({ mode, size = 16 }: { mode: ListedMode; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true" style={{ flex: "none" }}>
      {PATHS[mode]}
    </svg>
  );
}
