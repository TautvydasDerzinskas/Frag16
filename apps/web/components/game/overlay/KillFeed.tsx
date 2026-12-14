"use client";

// The kill feed in the top right, on every server (design/hud-feed-notices.html, option A): a glass row per death with
// the killer, the game's own weapon picture in white, a bloody head for a headshot, and the victim, in team colours.
// Our kills are edged in gold, our death in red; the newest row slides in at the bottom. On Zombie Plague servers
// infections are among the deaths, with the virus in place of a weapon.
import { useEffect, useState } from "react";
import { namer, type PlayerSource } from "@/lib/game/engine/players";
import type { Pictures } from "@/lib/game/model/pictures";
import { FEED_MS, type FeedTone, feedRow, visibleKills, weaponName, weaponPicture } from "@/lib/game/match/killFeed";
import type { MatchStore } from "@/lib/game/match/store";
import { useMatch } from "@/lib/game/match/useMatch";
import { BloodyHeadIcon } from "./icons";
import { useWake } from "./useWake";
import { VirusIcon } from "./zombieIcons";
import css from "./Overlay.module.scss";

const TONES: Record<FeedTone, string | undefined> = {
  T: css.t,
  CT: css.ct,
  zombie: css.z,
  human: css.h,
  teamKill: css.teamKill,
};

/**
 * The game's picture of the weapon, or the skull when it has none for it; the weapon's name until either loads. GunGame's
 * level card uses it too, in its own size, with the name beside it (`named` false).
 */
export function WeaponPicture({
  weapon,
  pictures,
  className = css.feedPicture,
  named = true,
}: {
  weapon: string;
  pictures: Pictures | undefined;
  className?: string;
  named?: boolean;
}) {
  const [url, setUrl] = useState<string | undefined>();
  useEffect(() => {
    let live = true;
    void (async () => {
      const found = (await pictures?.hud(weaponPicture(weapon))) ?? (await pictures?.hud("d_skull"));
      if (live) setUrl(found);
    })();
    return () => {
      live = false;
    };
  }, [pictures, weapon]);
  const name = weaponName(weapon);
  if (!url) return named ? <span className={css.feedWeapon}>{name}</span> : null;
  return named ? (
    <img className={className} src={url} alt={name} title={name} />
  ) : (
    <img className={className} src={url} alt="" />
  );
}

export function KillFeed({
  store,
  me,
  players,
  pictures,
}: {
  store: MatchStore;
  me: number | null;
  players: PlayerSource | undefined;
  pictures: Pictures | undefined;
}) {
  const kills = useMatch(store, (s) => s.kills);
  const roster = useMatch(store, (s) => s.players);
  const zombie = useMatch(store, (s) => s.zombie !== null);
  const [now, setNow] = useState(() => Date.now());
  const shown = visibleKills(kills, now);
  // The oldest entry goes first.
  useWake(shown[0] ? shown[0].at + FEED_MS : null, setNow);
  if (shown.length === 0) return null;
  const nameOf = namer(players);
  const name = (index: number) => nameOf(index) ?? "A player";
  return (
    <ol className={css.feed} aria-label={zombie ? "Kills and infections" : "Kills"}>
      {shown.map((kill) => {
        const row = feedRow(kill, me, (index) => roster[index]?.team, zombie);
        return (
          <li key={row.key} className={row.mine === "kill" ? css.mine : row.mine === "death" ? css.died : undefined}>
            {row.killer && (
              <span className={`${css.feedName} ${row.killer.tone ? TONES[row.killer.tone] : ""}`}>
                {name(row.killer.index)}
              </span>
            )}
            {row.infection ? (
              <span className={css.virus} title="infected">
                <VirusIcon />
              </span>
            ) : (
              <WeaponPicture weapon={row.weapon} pictures={pictures} />
            )}
            {row.headshot && (
              <span className={css.headshot} title="Headshot">
                <BloodyHeadIcon />
              </span>
            )}
            <span className={`${css.feedName} ${row.victim.tone ? TONES[row.victim.tone] : ""}`}>
              {name(row.victim.index)}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
