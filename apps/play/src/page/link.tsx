// next/link on the play page, which has no Next.js router: a plain link. scripts/build.ts points next/link here.
import type { AnchorHTMLAttributes } from "react";

export default function Link({ children, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  return <a {...props}>{children}</a>;
}
