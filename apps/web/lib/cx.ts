/** Joins class names, skipping falsy entries: `cx(css.row, selected && css.sel, "mono")`. */
export function cx(...names: (string | false | null | undefined)[]): string {
  return names.filter(Boolean).join(" ");
}
