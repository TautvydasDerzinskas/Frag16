"use client";

// Zombie Plague's HUD, from design/zombie-hud.html: the infection meter (B) in place of the score strip, the banner
// under it (the kill feed, with infections, is KillFeed's on every server), the role tag over the player's real health (A), ammo packs in place
// of money, and a green edge on the screen while we're a zombie. The nemesis and the survivor wear their own colours,
// red and gold, with their own pictures and a portrait of their model (design/zombie-menus.html, R1). The numbers
// come from Frag16 Server's bridge (see lib/game/match/zombie.ts).
import { useState } from "react";
import { namer, type PlayerSource } from "@/lib/game/engine/players";
import { type ModelLook, type Pictures, playerModelPath } from "@/lib/game/model/pictures";
import type { MatchStore } from "@/lib/game/match/store";
import { useMatch } from "@/lib/game/match/useMatch";
import { watchedZombie } from "@/lib/game/match/watching";
import {
  type Banner,
  isZombie,
  ROLE_NAMES,
  roleTone,
  type Tone,
  type ZombieRole,
  zombieBanner,
} from "@/lib/game/match/zombie";
import { Clock } from "./Clock";
import { useWake } from "./useWake";
import { ModelImage } from "./GamePictures";
import { HumanIcon, NemesisIcon, SurvivorIcon, ZombieIcon, ZombiePicture } from "./zombieIcons";
import css from "./Overlay.module.scss";

const count = (n: number) => n.toLocaleString("en-US");

/** Infection meter: zombies alive against humans alive, with the round score and clock under it. */
export function ZombieMeter({ store }: { store: MatchStore }) {
  const zombies = useMatch(store, (s) => s.zombie?.zombies ?? 0);
  const humans = useMatch(store, (s) => s.zombie?.humans ?? 0);
  const teams = useMatch(store, (s) => s.teams);
  const share = zombies + humans > 0 ? (zombies / (zombies + humans)) * 100 : 0;
  return (
    <div
      className={css.meter}
      aria-label={`${zombies} zombies and ${humans} humans alive. Rounds: zombies ${teams.T}, humans ${teams.CT}`}
    >
      <span className={`${css.meterSide} ${css.z}`}>
        <ZombieIcon />
        {zombies}
      </span>
      <span className={css.tug} aria-hidden="true">
        {share > 0 && <i className={css.tugZombies} style={{ inlineSize: `${share}%` }} />}
        {share < 100 && <i className={css.tugHumans} />}
      </span>
      <span className={`${css.meterSide} ${css.h}`}>
        {humans}
        <HumanIcon />
      </span>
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

const TONES: Record<Tone, string | undefined> = {
  z: css.toneZ,
  h: css.toneH,
  nemesis: css.toneNemesis,
  survivor: css.toneSurvivor,
  warn: css.toneWarn,
};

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
    look: {
      width: 58,
      height: 58,
      crop: "bust",
      sequence: "ref_aim_m249",
      blend: 4,
      held: "cstrike/models/p_m249.mdl",
    },
  },
};

/** The banner's picture: the picked player's model once it's drawn, else the banner's icon. */
function BannerPicture({
  banner,
  players,
  pictures,
}: {
  banner: Banner;
  players: PlayerSource | undefined;
  pictures: Pictures | undefined;
}) {
  const icon = banner.icon && <ZombiePicture icon={banner.icon} />;
  const portrait = PORTRAITS[banner.tone];
  if (banner.portrait === undefined || !portrait || !pictures) return icon;
  const worn = players?.read().find((p) => p.index === banner.portrait)?.model ?? "";
  const path = playerModelPath(portrait.model(worn));
  if (!path) return icon;
  return (
    <span className={css.portrait}>
      <ModelImage pictures={pictures} look={{ path, ...portrait.look }} alt="" fallback={icon} />
    </span>
  );
}

/** The round's announcements under the meter: countdown, the mode and who it picked, our infection, the winner. */
export function ZombieBanner({
  store,
  me,
  players,
  pictures,
}: {
  store: MatchStore;
  me: number | null;
  players: PlayerSource | undefined;
  pictures?: Pictures;
}) {
  const zombie = useMatch(store, (s) => s.zombie);
  const kills = useMatch(store, (s) => s.kills);
  const [now, setNow] = useState(() => Date.now());
  const banner = zombie ? zombieBanner(zombie, kills, me, namer(players), now) : null;
  useWake(banner?.until ?? null, setNow);
  if (!banner) return null;
  // The countdown changes every second; only the announcements are read out.
  const live = banner.big === undefined;
  return (
    <div
      key={live ? banner.title : "countdown"}
      className={`${css.banner} ${TONES[banner.tone]}`}
      role={live ? "status" : undefined}
    >
      <span className={css.bannerBig}>
        {banner.big ?? <BannerPicture banner={banner} players={players} pictures={pictures} />}
      </span>
      <span className={css.bannerTitle}>{banner.title}</span>
      <span className={css.bannerSub}>{banner.sub}</span>
    </div>
  );
}

function RoleIcon({ role }: { role: ZombieRole }) {
  if (role === "nemesis") return <NemesisIcon />;
  if (role === "survivor") return <SurvivorIcon />;
  return isZombie(role) ? <ZombieIcon /> : <HumanIcon />;
}

type RoleCardProps = { role: ZombieRole; health: number; full: number; armor: number };

/** A role over its real health (the game's own health message stops at 255), with a bar against the role's full health. */
function RoleCard({ role, health, full, armor }: RoleCardProps) {
  const zombie = isZombie(role);
  const share = full > 0 ? Math.min(100, (health / full) * 100) : 0;
  return (
    <div className={`${css.zombieVitals} ${TONES[roleTone(role)]}`}>
      <span className={css.tag}>
        <RoleIcon role={role} />
        {ROLE_NAMES[role].toUpperCase()}
      </span>
      <div className={css.vitals}>
        <span className={`${css.big} ${css.roleHealth} ${!zombie && health <= 25 ? css.low : ""}`}>
          {count(health)}
          <small> HP</small>
        </span>
        {/* Zombies have no armour. */}
        {!zombie && (
          <span className={css.big} style={{ opacity: 0.85 }}>
            {armor}
            <small> AR</small>
          </span>
        )}
      </div>
      <span className={css.healthBar} aria-hidden="true">
        <b style={{ inlineSize: `${share}%` }} />
      </span>
    </div>
  );
}

/** Our role over our real health. */
export function ZombieVitals({ store }: { store: MatchStore }) {
  const role = useMatch(store, (s) => s.zombie?.role ?? "none");
  const health = useMatch(store, (s) => s.zombie?.health ?? 0);
  const full = useMatch(store, (s) => s.zombie?.maxHealth ?? 0);
  const armor = useMatch(store, (s) => s.hud.armor);
  return <RoleCard role={role} health={health} full={full} armor={armor} />;
}

/**
 * While dead or spectating, the same card for the player the camera follows, in place of Zombie Plague's own
 * "Spectating" text, which Frag16 Server leaves out for the web client.
 */
export function WatchedZombieVitals({ store }: { store: MatchStore }) {
  const watched = useMatch(store, watchedZombie);
  if (!watched) return null;
  return <RoleCard role={watched.role} health={watched.health} full={watched.maxHealth} armor={watched.armor} />;
}

/** ZP's currency, where the money is on other servers. */
export function AmmoPacks({ store }: { store: MatchStore }) {
  const packs = useMatch(store, (s) => s.zombie?.ammoPacks ?? 0);
  return (
    <div className={`${css.wallet} ${css.packs}`}>
      {count(packs)}
      <small> AMMO PACKS</small>
    </div>
  );
}

/** A faint edge on the screen while we're a zombie and the round is on: green, or red for the nemesis. */
export function ZombieVignette({ store }: { store: MatchStore }) {
  const role = useMatch(store, (s) =>
    s.zombie && isZombie(s.zombie.role) && s.zombie.winner === null ? s.zombie.role : null,
  );
  return role ? <div className={`${css.vignette} ${TONES[roleTone(role)]}`} aria-hidden="true" /> : null;
}
