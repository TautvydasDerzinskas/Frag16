// The game's status bar line: CS's target ID ("Friend: name  Health: 100%") or a plugin's text, such as War3FT's
// race and XP. Formatted as the game's client does it (statusbar.cpp): each line of the text may start with the
// index of a value that must be non-zero for the line to show (no index, or 0, always shows), the lines that show
// run together, and %pN, %iN and %cN stand for a player's name, a number and what that player is to us (values
// sent with StatusValue); %h is the word Health and %% a percent sign.

export type StatusSegment = { text: string; /** A player's name, coloured by team. */ player?: number };

/** Values the text can refer to; index 0 always counts as set. */
const VALUES = 8;
const KIND: Record<number, string> = { 1: "Friend", 2: "Enemy", 3: "Hostage" };

export function formatStatus(
  text: string,
  values: Readonly<Record<number, number>>,
  nameOf: (index: number) => string | undefined,
): StatusSegment[] {
  const value = (i: number) => (i === 0 ? 1 : (values[i] ?? 0));
  const out: StatusSegment[] = [];
  const add = (part: string, player?: number) => {
    if (!part) return;
    const last = out.at(-1);
    if (player === undefined && last && last.player === undefined) last.text += part;
    else out.push(player === undefined ? { text: part } : { text: part, player });
  };
  for (const line of text.split("\n")) {
    if (!line) continue;
    const lead = line.match(/^\d+/)?.[0];
    const index = lead ? Number(lead) : 0;
    if (index >= VALUES || value(index) === 0) continue;
    const body = lead ? line.slice(lead.length) : line;
    let at = 0;
    for (const m of body.matchAll(/%(.)(\d*)/g)) {
      add(body.slice(at, m.index));
      at = m.index + m[0].length;
      const [, kind, digits] = m;
      if (kind === "%") {
        add("%" + digits);
        continue;
      }
      const n = digits ? Number(digits) : 0;
      if (n >= VALUES) continue;
      const v = value(n);
      if (kind === "p") add(nameOf(v) ?? "******", v);
      else if (kind === "i") add(String(v));
      else if (kind === "c") add(KIND[v] ?? "");
      else if (kind === "h") add("Health" + digits);
    }
    add(body.slice(at));
  }
  const first = out[0];
  if (first && first.player === undefined) first.text = first.text.trimStart();
  return out.filter((s) => s.text !== "");
}
