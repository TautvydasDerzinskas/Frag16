import type { ReactNode } from "react";
import { LogoIcon } from "./Icons";

export function Window({ title, children, wide }: { title: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className="center">
      <section className="win raised" style={wide ? { width: "min(560px, 100%)" } : undefined} aria-label={title}>
        <div className="win-title">
          <LogoIcon />
          {title}
        </div>
        <div className="win-body">{children}</div>
      </section>
    </div>
  );
}

/** Tabs whose screens are still being designed (layout options come first). */
export function ComingSoon({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Window title={title}>
      <h1 className="h">{title}</h1>
      <p style={{ margin: 0 }}>{children}</p>
      <p className="muted" style={{ margin: 0 }}>
        Coming soon.
      </p>
    </Window>
  );
}
