"use client";

// Chat and radio lines at the top of the HUD's bottom-left stack (design/hud-chat-war3.html, option A), in place of
// the game's own chat, which sat under the stack: the last few, each for eight seconds, names in team colours, radio,
// team and dead lines tagged. Typing a message stays the game's own.
import { useEffect, useState } from "react";
import { type ChatLine, type ChatSpan, type ChatTag, freshLines, nextStale } from "@/lib/game/match/chat";
import type { TeamName } from "@/lib/game/match/messages";
import type { MatchStore } from "@/lib/game/match/store";
import { useMatch } from "@/lib/game/match/useMatch";
import css from "./Overlay.module.scss";

const TAGS: Record<ChatTag, { label: string; className: string | undefined }> = {
  radio: { label: "Radio", className: css.tagRadio },
  team: { label: "Team", className: css.tagTeam },
  dead: { label: "Dead", className: css.tagDead },
  spec: { label: "Spec", className: css.tagSpec },
};

const teamClass = (team: TeamName | null) => (team === "T" ? css.t : team === "CT" ? css.ct : undefined);

function toneClass(tone: ChatSpan["tone"], team: TeamName | null): string | undefined {
  if (tone === "green") return css.chatGreen;
  if (tone === "team") return teamClass(team) ?? css.chatGreen;
  return undefined;
}

function Line({ line }: { line: ChatLine }) {
  const kind = line.tags.includes("radio") ? css.chatRadio : line.name ? undefined : css.chatServer;
  return (
    <p className={`${css.chatLine} ${kind ?? ""}`}>
      {line.tags.map((tag) => (
        <span key={tag} className={`${css.chatTag} ${TAGS[tag].className ?? ""}`}>
          {TAGS[tag].label}
        </span>
      ))}
      {line.name && <b className={teamClass(line.team)}>{line.name}</b>}
      <span className={css.chatText}>
        {line.spans.map((span, i) => (
          <span key={i} className={toneClass(span.tone, line.team)}>
            {span.text}
          </span>
        ))}
      </span>
    </p>
  );
}

export function Chat({ store }: { store: MatchStore }) {
  const lines = useMatch(store, (s) => s.chat);
  const [now, setNow] = useState(() => Date.now());
  // A new line is newer than `now`, so it shows at once; this redraws when the oldest shown line's time is up.
  useEffect(() => {
    const staleAt = nextStale(lines, now);
    if (staleAt === null) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.max(0, staleAt - Date.now()));
    return () => clearTimeout(timer);
  }, [lines, now]);
  const shown = freshLines(lines, now);
  if (shown.length === 0) return null;
  return (
    <div className={css.chat} role="log" aria-live="polite" aria-label="Chat">
      {shown.map((line) => (
        <Line key={line.id} line={line} />
      ))}
    </div>
  );
}
