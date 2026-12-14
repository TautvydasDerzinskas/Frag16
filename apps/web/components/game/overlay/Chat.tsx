"use client";

// Chat and radio lines at the top of the HUD's bottom-left stack (design/hud-chat-war3.html, option A), in place of
// the game's own chat, which sat under the stack: the last few, each for eight seconds, names in team colours, radio,
// team and dead lines tagged. Under them, while the player types (Y, U), our chat box, in place of the game's faint
// "say:" line at the top of the screen; the recent lines stay up while it's open.
import { useEffect, useRef, useState } from "react";
import { type ChatLine, type ChatSpan, type ChatTag, nextStale, shownLines } from "@/lib/game/match/chat";
import { type ChatAudience, fitSay } from "@/lib/game/match/chatBox";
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

export type ChatBoxProps = {
  audience: ChatAudience;
  text: string;
  onText: (text: string) => void;
  /** The player's team, whose colour marks a line to the team. */
  team: TeamName | null;
};

/** The box a line is typed in. Its keys come from the game's overlay, which sends the line on Enter (chatBox.ts). */
function Box({ audience, text, onText, team }: ChatBoxProps) {
  const input = useRef<HTMLInputElement>(null);
  // The box keeps the focus while it shows, so a click on the game can't take the typing from it.
  const focus = () => input.current?.focus({ preventScroll: true });
  useEffect(focus, []);
  const toTeam = audience === "team";
  return (
    <label className={`${css.chatLine} ${css.chatBox} ${toTeam ? teamClass(team) : ""}`} data-audience={audience}>
      <span className={`${css.chatTag} ${toTeam ? css.tagTeam : css.tagAll}`}>{toTeam ? "Team" : "All"}</span>
      <input
        ref={input}
        className={css.chatInput}
        value={text}
        onChange={(e) => onText(fitSay(e.target.value))}
        onBlur={() => setTimeout(focus)}
        aria-label={toTeam ? "Say to your team" : "Say to everyone"}
        placeholder={toTeam ? "Say to your team" : "Say to everyone"}
        autoComplete="off"
        spellCheck={false}
        enterKeyHint="send"
      />
      <span className={css.chatKeys} aria-hidden="true">
        <kbd>Tab</kbd> {toTeam ? "to all" : "to team"} · <kbd>Esc</kbd> cancel
      </span>
    </label>
  );
}

export function Chat({ store, box }: { store: MatchStore; box: ChatBoxProps | null }) {
  const lines = useMatch(store, (s) => s.chat);
  const [now, setNow] = useState(() => Date.now());
  const open = box !== null;
  // As the box closes, the lines that went stale while it was open go.
  useEffect(() => {
    if (!open) setNow(Date.now());
  }, [open]);
  // A new line is newer than `now`, so it shows at once; this redraws when the oldest shown line's time is up.
  useEffect(() => {
    const staleAt = nextStale(lines, now);
    if (staleAt === null) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.max(0, staleAt - Date.now()));
    return () => clearTimeout(timer);
  }, [lines, now]);
  const shown = shownLines(lines, now, open);
  if (shown.length === 0 && !box) return null;
  return (
    <div className={`${css.chat} ${open ? css.chatOpen : ""}`}>
      {shown.length > 0 && (
        <div className={css.chatLines} role="log" aria-live="polite" aria-label="Chat">
          {shown.map((line) => (
            <Line key={line.id} line={line} />
          ))}
        </div>
      )}
      {box && <Box {...box} />}
    </div>
  );
}
