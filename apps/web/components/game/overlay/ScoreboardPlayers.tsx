import { COUNTRIES } from "@/lib/game/country";
import type { Row } from "@/lib/game/match/scoreboard";
import { AdminShieldIcon, BombIcon, HiddenFlagIcon, RobotIcon, SkullIcon } from "./icons";
import css from "./Overlay.module.scss";
import flags from "./Flags.module.scss";

export function PlayerName({ row, showBomb, badge }: { row: Row; showBomb?: boolean; badge?: string }) {
  const country = row.country && COUNTRIES.get(row.country);
  return (
    <span className={css.identity}>
      {showBomb !== undefined && (
        <span className={css.mark}>
          {row.dead ? (
            <SkullIcon />
          ) : showBomb && row.bomb ? (
            <span className={css.bomb}>
              <BombIcon />
            </span>
          ) : null}
        </span>
      )}
      {row.bot ? (
        <span className={css.botIcon} role="img" aria-label="Bot">
          <RobotIcon />
        </span>
      ) : country ? (
        <span className={flags.flag} data-country={row.country} role="img" aria-label={country} title={country} />
      ) : (
        <span className={css.hiddenFlag} role="img" aria-label="No country flag" title="No country flag">
          <HiddenFlagIcon />
        </span>
      )}
      <bdi className={css.playerName}>{row.name}</bdi>
      {badge && <small className={css.roleBadge}>{badge}</small>}
      {row.admin && (
        <span className={css.adminShield} role="img" aria-label="Admin">
          <AdminShieldIcon />
        </span>
      )}
    </span>
  );
}

export function ScoreboardFooter({ spectators }: { spectators: Row[] }) {
  return (
    <div className={css.spectators}>
      {spectators.length > 0 && (
        <>
          Spectating{" "}
          {spectators.map((row) => (
            <PlayerName key={row.index} row={row} />
          ))}
        </>
      )}
      <span className={css.legend}>
        <span className={css.adminShield}>
          <AdminShieldIcon /> Admin
        </span>
        <span className={css.botIcon}>
          <RobotIcon /> Bot
        </span>
      </span>
    </div>
  );
}
