"use client";

// Zombie Plague's HUD, from design/zombie-hud.html: the infection meter (B) in place of the score strip, the banner
// under it and the kill feed with infections (D), the role tag over the player's real health (A), ammo packs in place
// of money, and a green edge on the screen while we're a zombie. The nemesis and the survivor wear their own colours,
// red and gold, with their own pictures and a portrait of their model (design/zombie-menus.html, R1). The numbers
// come from Outpost's bridge (see lib/game/match/zombie.ts).
import { useEffect, useState } from "react";
import type { PlayerSource } from "@/lib/game/engine/players";
import { type ModelLook, type Pictures, playerModelPath } from "@/lib/game/model/pictures";
import type { TeamName } from "@/lib/game/match/messages";
import type { MatchStore } from "@/lib/game/match/store";
import { useMatch } from "@/lib/game/match/useMatch";
import {
  type Banner, FEED_MS, isInfection, isZombie, type Kill, ROLE_NAMES, roleTone, type Tone, visibleKills, weaponName, type ZombieRole, zombieBanner,
} from "@/lib/game/match/zombie";
import { Clock } from "./Clock";
import { ModelImage } from "./GamePictures";
import { HumanIcon, NemesisIcon, SurvivorIcon, VirusIcon, ZombieIcon, ZombiePicture } from "./zombieIcons";
import css from "./Overlay.module.scss";

const count = (n: number) => n.toLocaleString("en-US");

/** Moves `now` on at `at` (ms, Date.now() based), when what the component shows runs out; never when null. */
function useWake(at: number | null, setNow: (now: number) => void): void {
  useEffect(() => {
    if (at === null) return;
    const wait = setTimeout(() => setNow(Date.now()), Math.max(0, at - Date.now()) + 20);
    return () => clearTimeout(wait);
  }, [at, setNow]);
}

/** Names players as the scoreboard does; read only when something needs a name. */
function namer(players: PlayerSource | undefined): (index: number) => string | undefined {
  let info: ReturnType<PlayerSource["read"]> | undefined;
  return (index) => (info ??= players?.read() ?? []).find((p) => p.index === index)?.name;
}

/** Infection meter: zombies alive against humans alive, with the round score and clock under it. */
export function ZombieMeter({ store }: { store: MatchStore }) {
  const zombies = useMatch(store, (s) => s.zombie?.zombies ?? 0);
  const humans = useMatch(store, (s) => s.zombie?.humans ?? 0);
  const teams = useMatch(store, (s) => s.teams);
  const share = zombies + humans > 0 ? (zombies / (zombies + humans)) * 100 : 0;
  return (
    <div className={css.meter} aria-label={`${zombies} zombies and ${humans} humans alive. Rounds: zombies ${teams.T}, humans ${teams.CT}`}>
      <span className={`${css.meterSide} ${css.z}`}><ZombieIcon />{zombies}</span>
      <span className={css.tug} aria-hidden="true">
        {share > 0 && <i className={css.tugZombies} style={{ inlineSize: `${share}%` }} />}
        {share < 100 && <i className={css.tugHumans} />}
      </span>
      <span className={`${css.meterSide} ${css.h}`}>{humans}<HumanIcon /></span>
      <span className={css.meterScore}>
        <small className={css.z}>ZOMBIES</small>
        <b>{teams.T}</b>
        <span aria-hidden="true">·</span>
        <Clock store={store} />
        <span aria-hidden="true">·</span>
        <b>{teams.CT}</b>
        <small className={css.h}>HUMANS</small>
      </span>
    </div>
  );
}

const TONES: Record<Tone, string | undefined> = { z: css.toneZ, h: css.toneH, nemesis: css.toneNemesis, survivor: css.toneSurvivor, warn: css.toneWarn };

/** The game's own player models: what humans wear. */
const HUMAN_MODELS = new Set(["arctic", "gign", "gsg9", "guerilla", "leet", "sas", "terror", "urban", "vip"]);

/**
 * A portrait's model, pose and size: the nemesis bares its claws, the survivor holds ZP's machine gun. ZP changes the
 * picked player's model a moment after the banner shows, so a nemesis still in a human model gets ZP's own nemesis
 * model, and a survivor not (yet) in a human model gets one.
 */
const PORTRAITS: Partial<Record<Tone, { model: (worn: string) => string; look: Omit<ModelLook, "path"> }>> = {
  nemesis: {
    model: (worn) => (worn && !HUMAN_MODELS.has(worn) ? worn : "zombie_source"),
    look: { width: 58, height: 58, crop: "bust", sequence: "ref_aim_knife", blend: 4 },
  },
  survivor: {
    model: (worn) => (HUMAN_MODELS.has(worn) ? worn : "sas"),
    look: { width: 58, height: 58, crop: "bust", sequence: "ref_aim_m249", blend: 4, held: "cstrike/models/p_m249.mdl" },
  },
};

/** The banner's picture: the picked player's model once it's drawn, else the banner's icon. */
function BannerPicture({ banner, players, pictures }: { banner: Banner; players: PlayerSource | undefined; pictures: Pictures | undefined }) {
  const icon = banner.icon && <ZombiePicture icon={banner.icon} />;
  const portrait = PORTRAITS[banner.tone];
  if (banner.portrait === undefined || !portrait || !pictures) return icon;
  const worn = players?.read().find((p) => p.index === banner.portrait)?.model ?? "";
  const path = playerModelPath(portrait.model(worn));
  if (!path) return icon;
  return <span className={css.portrait}><ModelImage pictures={pictures} look={{ path, ...portrait.look }} alt="" fallback={icon} /></span>;
}

/** The round's announcements under the meter: countdown, the mode and who it picked, our infection, the winner. */
export function ZombieBanner({ store, me, players, pictures }: { store: MatchStore; me: number | null; players: PlayerSource | undefined; pictures?: Pictures }) {
  const zombie = useMatch(store, (s) => s.zombie);
  const kills = useMatch(store, (s) => s.kills);
  const [now, setNow] = useState(() => Date.now());
  const banner = zombie ? zombieBanner(zombie, kills, me, namer(players), now) : null;
  useWake(banner?.until ?? null, setNow);
  if (!banner) return null;
  // The countdown changes every second; only the announcements are read out.
  const live = banner.big === undefined;
  return (
    <div key={live ? banner.title : "countdown"} className={`${css.banner} ${TONES[banner.tone]}`} role={live ? "status" : undefined}>
      <span className={css.bannerBig}>{banner.big ?? <BannerPicture banner={banner} players={players} pictures={pictures} />}</span>
      <span className={css.bannerTitle}>{banner.title}</span>
      <span className={css.bannerSub}>{banner.sub}</span>
    </div>
  );
}

const side = (team: TeamName | undefined) => (team === "T" ? css.z : team === "CT" ? css.h : undefined);

/** Every death and infection, in the corner where the game shows its kill feed (which is hidden on these servers). */
export function ZombieFeed({ store, me, players }: { store: MatchStore; me: number | null; players: PlayerSource | undefined }) {
  const kills = useMatch(store, (s) => s.kills);
  const roster = useMatch(store, (s) => s.players);
  const [now, setNow] = useState(() => Date.now());
  const shown = visibleKills(kills, now);
  // The oldest entry goes first.
  useWake(shown[0] ? shown[0].at + FEED_MS : null, setNow);
  if (shown.length === 0) return null;
  const nameOf = namer(players);
  const name = (index: number) => nameOf(index) ?? "A player";
  const entry = (k: Kill) => {
    const infection = isInfection(k);
    const byPlayer = k.killer > 0 && k.killer !== k.victim;
    return (
      <li key={`${k.at}:${k.killer}:${k.victim}`} className={me !== null && (k.killer === me || k.victim === me) ? css.mine : undefined}>
        {byPlayer && <span className={infection ? css.z : side(roster[k.killer]?.team)}>{name(k.killer)}</span>}
        {infection ? (
          <span className={css.virus} title="infected"><VirusIcon /></span>
        ) : (
          <span className={css.feedWeapon}>{byPlayer ? weaponName(k.weapon) : "died"}{k.headshot && <small> HS</small>}</span>
        )}
        <span className={infection ? css.h : side(roster[k.victim]?.team)}>{name(k.victim)}</span>
      </li>
    );
  };
  return <ol className={css.feed} aria-label="Kills and infections">{shown.map(entry)}</ol>;
}

function RoleIcon({ role }: { role: ZombieRole }) {
  if (role === "nemesis") return <NemesisIcon />;
  if (role === "survivor") return <SurvivorIcon />;
  return isZombie(role) ? <ZombieIcon /> : <HumanIcon />;
}

/** Our role over our real health (the game's own health message stops at 255), with a bar against the role's full health. */
export function ZombieVitals({ store }: { store: MatchStore }) {
  const role = useMatch(store, (s) => s.zombie?.role ?? "none");
  const health = useMatch(store, (s) => s.zombie?.health ?? 0);
  const full = useMatch(store, (s) => s.zombie?.maxHealth ?? 0);
  const armor = useMatch(store, (s) => s.hud.armor);
  const zombie = isZombie(role);
  const share = full > 0 ? Math.min(100, (health / full) * 100) : 0;
  return (
    <div className={`${css.zombieVitals} ${TONES[roleTone(role)]}`}>
      <span className={css.tag}><RoleIcon role={role} />{ROLE_NAMES[role].toUpperCase()}</span>
      <div className={css.vitals}>
        <span className={`${css.big} ${css.roleHealth} ${!zombie && health <= 25 ? css.low : ""}`}>{count(health)}<small> HP</small></span>
        {/* Zombies have no armour. */}
        {!zombie && <span className={css.big} style={{ opacity: 0.85 }}>{armor}<small> AR</small></span>}
      </div>
      <span className={css.healthBar} aria-hidden="true"><b style={{ inlineSize: `${share}%` }} /></span>
    </div>
  );
}

/** ZP's currency, where the money is on other servers. */
export function AmmoPacks({ store }: { store: MatchStore }) {
  const packs = useMatch(store, (s) => s.zombie?.ammoPacks ?? 0);
  return <div className={`${css.wallet} ${css.packs}`}>{count(packs)}<small> AMMO PACKS</small></div>;
}

/** A faint edge on the screen while we're a zombie and the round is on: green, or red for the nemesis. */
export function ZombieVignette({ store }: { store: MatchStore }) {
  const role = useMatch(store, (s) => (s.zombie && isZombie(s.zombie.role) && s.zombie.winner === null ? s.zombie.role : null));
  return role ? <div className={`${css.vignette} ${TONES[roleTone(role)]}`} aria-hidden="true" /> : null;
}
