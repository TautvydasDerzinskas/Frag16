"use client";

// Our screens over the running game: the HUD, the scoreboard (Tab), the team and skin pickers, the buy screen (B)
// and plugin menus, with Zombie Plague's as a shop board. One key handler, ahead of the game's, decides which keys are ours (lib/game/match/keys).
import { useCallback, useEffect, useRef, useState } from "react";
import type { MatchLink } from "@/lib/game/match/attach";
import { type BuyTeam, DEFAULT_RULES } from "@/lib/game/match/buy";
import { grenadeCommand } from "@/lib/game/match/grenades";
import { type KeyContext, routeKey } from "@/lib/game/match/keys";
import { closeMenu, playing } from "@/lib/game/match/state";
import { useCamera } from "@/lib/game/match/useCamera";
import { useMatch } from "@/lib/game/match/useMatch";
import { zombieShop } from "@/lib/game/match/zombieShop";
import { Hud } from "./Hud";
import { BuyScreen, SkinPicker, TeamPicker, TextMenu } from "./Menus";
import { RadioCard } from "./RadioCard";
import { Scoreboard } from "./Scoreboard";
import { ZombieShop } from "./ZombieShop";
import css from "./Overlay.module.scss";

type Props = { link: MatchLink; serverName: string; map: string; paused: boolean; onPause: () => void };

/** Our player index, from the game's player list; it doesn't change while connected. */
function useMe(link: MatchLink): number | null {
  const [me, setMe] = useState<number | null>(null);
  useEffect(() => {
    if (me !== null || !link.players) return;
    const look = () => {
      const index = link.players?.read().find((p) => p.me)?.index;
      if (index) setMe(index);
    };
    look();
    const retry = setInterval(look, 1000);
    return () => clearInterval(retry);
  }, [link, me]);
  return me;
}

export function GameOverlay({ link, serverName, map, paused, onPause }: Props) {
  const { store } = link;
  const me = useMe(link);
  useCamera(link, me);
  const menu = useMatch(store, (s) => s.menu);
  const team = useMatch(store, (s): BuyTeam | null => {
    const t = me === null ? undefined : s.players[me]?.team;
    return t === "T" || t === "CT" ? t : null;
  });
  const buyZone = useMatch(store, (s) => s.hud.buyZone);
  const grenade = useMatch(store, (s) => grenadeCommand(s, me !== null && s.players[me]?.dead !== true && s.hud.health > 0));
  // The spectator bar's vote kick button, while the server says it's ready (voteKick.ts).
  const voteKick = useMatch(store, (s) => s.voteKick?.state === "ready" && !playing(s, me));
  // Ammo packs on a Zombie Plague server, whose menus become a shop; null elsewhere.
  const packs = useMatch(store, (s) => s.zombie?.ammoPacks ?? null);
  const shop = menu?.kind === "text" && packs !== null ? zombieShop(menu.text, menu.menu) : undefined;
  const [scores, setScores] = useState(false);
  const [buy, setBuy] = useState<KeyContext["buy"]>({ open: false, first: null });
  // The look the skin step shows large (0–3).
  const [preview, setPreview] = useState(0);
  const typing = useRef(false);

  const context = useRef<KeyContext>({ menu, buy, team, rules: DEFAULT_RULES, buyZone, typing: false, preview, grenade, voteKick });
  context.current = { menu, buy, team, rules: DEFAULT_RULES, buyZone, typing: typing.current, preview, grenade, voteKick };
  const pauseRef = useRef({ paused, onPause });
  pauseRef.current = { paused, onPause };

  const run = useCallback((commands: readonly string[]) => commands.forEach((c) => link.command(c)), [link]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (pauseRef.current.paused) {
        if (e.type === "keydown" && e.code === "Escape") {
          e.preventDefault();
          e.stopImmediatePropagation();
          pauseRef.current.onPause();
        }
        return;
      }
      const result = routeKey(e.code, e.type === "keydown", context.current);
      if (result.typing !== undefined) typing.current = result.typing;
      if (!result.take) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.repeat && e.code !== "Tab") return;
      if (result.scoreboard !== undefined) setScores(result.scoreboard);
      if (result.buy) setBuy(result.buy);
      if (result.preview) setPreview((p) => (p + result.preview! + 4) % 4);
      if (result.closeMenu) store.update(closeMenu);
      if (result.commands) run(result.commands);
      if (result.pause) pauseRef.current.onPause();
    };
    const onBlur = () => setScores(false);
    window.addEventListener("keydown", onKey, { capture: true });
    window.addEventListener("keyup", onKey, { capture: true });
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKey, { capture: true });
      window.removeEventListener("keyup", onKey, { capture: true });
      window.removeEventListener("blur", onBlur);
    };
  }, [run, store]);

  // The server's own buy menu (its "buy" command, or a plugin) opens ours instead.
  useEffect(() => {
    if (menu?.kind !== "game" || menu.screen !== "buy") return;
    setBuy({ open: true, first: null });
    store.update(closeMenu);
  }, [menu, store]);

  // Each skin step starts on the first look.
  useEffect(() => {
    if (menu?.kind === "game" && menu.screen === "skin") setPreview(0);
  }, [menu]);

  // A plugin menu with a time limit closes itself.
  useEffect(() => {
    if (menu?.kind !== "text" || menu.closesAt === null) return;
    const close = setTimeout(() => store.update(closeMenu), Math.max(0, menu.closesAt - Date.now()));
    return () => clearTimeout(close);
  }, [menu, store]);

  // Leaving the buy zone closes the buy screen, as in the game.
  useEffect(() => {
    if (!buyZone) setBuy((b) => (b.open ? { open: false, first: null } : b));
  }, [buyZone]);

  const pick = (key: number) => {
    const result = routeKey(key === 10 ? "Digit0" : `Digit${key}`, true, context.current);
    if (result.closeMenu) store.update(closeMenu);
    if (result.commands) run(result.commands);
  };
  const buyItem = (command: string) => {
    run([command]);
    setBuy({ open: false, first: null });
  };

  return (
    <div className={css.overlay}>
      <Hud store={store} me={me} players={link.players} pictures={link} command={(text) => run([text])} />
      {menu?.kind === "game" && menu.screen === "team" && <TeamPicker store={store} keys={menu.keys} pick={pick} />}
      {menu?.kind === "game" && menu.screen === "skin" && team && <SkinPicker link={link} team={team} preview={preview} onPreview={setPreview} pick={pick} />}
      {menu?.kind === "text" && (menu.radio
        ? <RadioCard radio={menu.radio} menu={menu.menu} keys={menu.keys} pick={pick} run={(command) => run([command])} />
        : shop
          ? <ZombieShop shop={shop} keys={menu.keys} packs={packs ?? 0} pictures={link} myModel={link.players?.read().find((p) => p.me)?.model} pick={pick} />
          : <TextMenu menu={menu.menu} keys={menu.keys} pick={pick} />)}
      {buy.open && team && <BuyScreen link={link} team={team} rules={DEFAULT_RULES} first={buy.first} choose={(first) => setBuy({ open: true, first })} buy={buyItem} />}
      {scores && <Scoreboard store={store} players={link.players} serverName={serverName} map={map} />}
    </div>
  );
}
