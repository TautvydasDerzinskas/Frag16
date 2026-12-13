"use client";

// The game's centre notices in our words, beside what each is about (design/hud-feed-notices.html, option B;
// lib/game/match/notices.ts): buying's refusals and the weapon's fire mode above the money, which sits on the game's
// own ammunition counter, and the rest under the crosshair. One at a time, as the game shows them.
import type { ReactNode } from "react";
import {
  FIRE_PIPS,
  NOTICE_SHOW_MS,
  type NoticeIcon,
  type NoticeSpot,
  type NoticeTone,
  noticeSpot,
} from "@/lib/game/match/notices";
import type { MatchState } from "@/lib/game/match/state";
import type { MatchStore } from "@/lib/game/match/store";
import { useMatch } from "@/lib/game/match/useMatch";
import { BanIcon, BombIcon, BrokeIcon, CartIcon, ClockIcon, DefuserIcon, PinIcon } from "./icons";
import { useShowing } from "./useShowing";
import css from "./Overlay.module.scss";

const ICONS: Record<NoticeIcon, () => ReactNode> = {
  coin: BrokeIcon,
  clock: ClockIcon,
  cart: CartIcon,
  ban: BanIcon,
  pin: PinIcon,
  bomb: BombIcon,
  defuser: DefuserIcon,
};
const TONES: Record<NoticeTone, string | undefined> = {
  refused: css.noticeRefused,
  mode: css.noticeMode,
  bomb: css.noticeBomb,
  info: css.noticeInfo,
};
const SPOTS: Record<NoticeSpot, string | undefined> = {
  money: css.noticeSide,
  weapon: css.noticeSide,
  centre: css.noticeCentre,
};

/** The latest notice while it shows, else null. */
export function useNotice(store: MatchStore): MatchState["notice"] {
  const notice = useMatch(store, (s) => s.notice);
  return useShowing(notice?.at ?? null, NOTICE_SHOW_MS) ? notice : null;
}

/** `alive`: whether the money and the ammunition are on screen for a notice to sit beside. */
export function Notice({ store, alive }: { store: MatchStore; alive: boolean }) {
  const shown = useNotice(store);
  if (!shown) return null;
  const { notice } = shown;
  const Icon = notice.icon ? ICONS[notice.icon] : null;
  return (
    <div className={`${css.notice} ${SPOTS[noticeSpot(notice, alive)]}`} role="status">
      {/* Keyed by number, so the same notice again shows afresh. */}
      <span key={shown.id} className={`${css.noticePill} ${TONES[notice.tone]}`}>
        {notice.fire ? (
          <span className={css.pips} aria-hidden="true">
            {Array.from({ length: FIRE_PIPS[notice.fire] }, (_, i) => (
              <i key={i} />
            ))}
          </span>
        ) : (
          Icon && <Icon />
        )}
        <span>
          {notice.who && <b className={css.t}>{notice.who} </b>}
          {notice.text}
        </span>
      </span>
    </div>
  );
}
