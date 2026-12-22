"use client";

// Our screens over the running game: the HUD, the scoreboard (Tab), the team and skin pickers, the buy screen (B)
// and plugin menus, with Zombie Plague's as a shop board, the admin command bar (F2, or ~ for admins) and the chat box
// (Y, U). One key handler, ahead of the game's, decides which keys are ours (lib/game/match/keys); while the admin bar
// or the chat box is open, it has the keyboard. The game's console never opens. On CSDM servers B opens the loadout
// screen in place of the buy screen, and each spawn shows the quick bar with the guns (lib/game/match/csdm). On War3FT
// servers its race menu is a film strip of portraits (RacePicker), its shops are the buy screen's categories 9 and 0
// (War3Shop), and middle click is the ultimate (design/war3-shop-races.html).
import type { RadarPicture } from "@frag16/protocol/radar";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LIST_COMMAND } from "@/lib/game/match/admin";
import { type Bar, barKey, type BarStep, barView, CLOSED_BAR, openBar } from "@/lib/game/match/adminBar";
import type { MatchLink } from "@/lib/game/match/attach";
import { type BuyTeam, DEFAULT_RULES } from "@/lib/game/match/buy";
import { type ChatAudience, chatBoxKey, sayCommand } from "@/lib/game/match/chatBox";
import {
  gunsCommand,
  type Loadout,
  CHANGE_MS,
  type LoadoutKey,
  type LoadoutScreen as Screen,
  onSpawn,
  openLoadout,
  QUICK_MS,
} from "@/lib/game/match/csdm";
import { grenadeCommand } from "@/lib/game/match/grenades";
import { isConsoleKey, type KeyContext, pauseEsc, routeKey, routeMouse } from "@/lib/game/match/keys";
import { holdScoreButton } from "@/lib/game/match/scoreButton";
import { closeMenu, playing } from "@/lib/game/match/state";
import { useCamera } from "@/lib/game/match/useCamera";
import { useMatch } from "@/lib/game/match/useMatch";
import { buyUnderRaceMenu, firstFocus, moveFocus, war3RaceMenu } from "@/lib/game/match/war3Races";
import { SHOP_COMMANDS, SHOP_KEYS, shopFor, shopPageOf, war3ShopMenu } from "@/lib/game/match/war3Shop";
import { zombieShop } from "@/lib/game/match/zombieShop";
import { AdminBar } from "./AdminBar";
import type { FpsToggle } from "./FpsCounter";
import { Hud } from "./Hud";
import { LoadoutScreen, QuickBar } from "./Loadout";
import { BuyScreen, SkinPicker, TeamPicker, TextMenu } from "./Menus";
import { RacePicker } from "./RacePicker";
import { RadioCard } from "./RadioCard";
import type { TvSetup } from "./RadarTv";
import { Scoreboard } from "./Scoreboard";
import { useHudSize } from "./useHudSize";
import { useShowing } from "./useShowing";
import { War3ShopAlone } from "./War3Shop";
import { ZombieShop } from "./ZombieShop";
import css from "./Overlay.module.scss";

type Props = {
  link: MatchLink;
  serverName: string;
  map: string;
  /** The map seen from above, for the radar; without it the radar is a plain square. */
  radar?: RadarPicture;
  paused: boolean;
  onPause: () => void;
  /** Counts the Esc menu's Admin menu presses: each one opens the admin bar. */
  adminAsk: number;
  /** Gives the game the keyboard and the mouse back, as the admin bar closes. */
  onResume: () => void;
  /** The FPS counter is on. */
  fps: boolean;
  /** The radar's luck roulette between rounds is on (the play setup's). */
  roulette: boolean;
  /** Shift+F or F8 turned the counter on or off, for the screen to keep. */
  onFps: (on: boolean) => void;
  /** The guns we come back with on CSDM servers, as the player profile keeps them; null before any are chosen. */
  guns: Loadout | null;
  /** Guns chosen on a CSDM server, for the screen to keep. */
  onGuns: (guns: Loadout) => void;
  /** The page's pictures folder (the map pictures'), where War3FT's race portraits are; without it, race emblems. */
  portraits?: string;
};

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

/** How often the open admin bar asks for its lists again, for players who come and go. */
const LIST_EVERY_MS = 4000;
/** How long after an action the bar asks again, for the change it made (a bot more, a player moved). */
const LIST_AFTER_MS = 600;

export function GameOverlay({
  link,
  serverName,
  map,
  radar,
  paused,
  onPause,
  adminAsk,
  onResume,
  fps,
  roulette,
  onFps,
  guns,
  onGuns,
  portraits,
}: Props) {
  const { store } = link;
  const me = useMe(link);
  const tv: TvSetup = { server: serverName, map, roulette };
  useCamera(link, me);
  // A dropped weapon can leave the inventory without a HUD message.
  useEffect(() => {
    const read = link.weapons;
    if (!read) return;
    const sync = () => {
      const weaponBits = read();
      if (weaponBits !== store.get().weaponBits) store.update((s) => ({ ...s, weaponBits }));
    };
    sync();
    const timer = setInterval(sync, 50);
    return () => clearInterval(timer);
  }, [link, store]);
  // Everything here grows with the game picture, as the game's own HUD does.
  const overlay = useRef<HTMLDivElement>(null);
  useHudSize(overlay);
  const menu = useMatch(store, (s) => s.menu);
  const team = useMatch(store, (s): BuyTeam | null => {
    const t = me === null ? undefined : s.players[me]?.team;
    return t === "T" || t === "CT" ? t : null;
  });
  const buyZone = useMatch(store, (s) => s.hud.buyZone);
  const grenade = useMatch(store, (s) =>
    grenadeCommand(s, me !== null && s.players[me]?.dead !== true && s.hud.health > 0),
  );
  // The spectator bar's vote kick button, while the server says it's ready (voteKick.ts).
  const voteKick = useMatch(store, (s) => s.voteKick?.state === "ready" && !playing(s, me));
  // Ammo packs on a Zombie Plague server, whose menus become a shop; null elsewhere.
  const packs = useMatch(store, (s) => s.zombie?.ammoPacks ?? null);
  const shop = menu?.kind === "text" && packs !== null ? zombieShop(menu.text, menu.menu) : undefined;
  // War3FT: the player's race and level, and its race menu or one of its shops, when that's the menu open.
  const war3 = useMatch(store, (s) => s.war3);
  const raceMenu = useMemo(() => (menu?.kind === "text" ? war3RaceMenu(menu.text) : undefined), [menu]);
  const war3Menu = useMemo(() => (menu?.kind === "text" ? war3ShopMenu(menu.text) : undefined), [menu]);
  // The race the race menu's film strip has open, by its place in the menu.
  const [raceFocus, setRaceFocus] = useState(0);
  const raceRef = useRef(raceMenu);
  raceRef.current = raceMenu;
  // Frag16 Server's admins: F2 opens the command bar on servers that run them, and ~ does for admins (adminBar.ts).
  const hasAdmins = useMatch(store, (s) => s.admin !== null);
  const role = useMatch(store, (s) => s.admin?.role ?? "none");
  const [bar, setBar] = useState<Bar>(CLOSED_BAR);
  // The bar as the key handler last left it, ahead of the next render.
  const barRef = useRef(bar);
  const [scores, setScores] = useState(false);
  const [buy, setBuy] = useState<KeyContext["buy"]>({ open: false, first: null });
  // The look the skin step shows large (0–3).
  const [preview, setPreview] = useState(0);
  // The chat box, while open: whom it says to and what's typed. The key handler reads both through a ref.
  const [chat, setChat] = useState<{ audience: ChatAudience; text: string } | null>(null);
  const chatRef = useRef(chat);

  // CSDM: the loadout screen while open, and the spawn whose quick bar was put away. The plugin keeps our guns for the
  // visit once told (`told`), so it's told only on the first spawn and when they change.
  const csdm = useMatch(store, (s) => s.csdm);
  const alive = useMatch(store, (s) => playing(s, me));
  const [loadout, setLoadout] = useState<Screen | null>(null);
  const [putAway, setPutAway] = useState<number | null>(null);
  const told = useRef(false);
  const immediate = useShowing(csdm?.spawnAt ?? null, CHANGE_MS) && alive;
  const quick = useShowing(csdm?.spawnAt ?? null, QUICK_MS) && alive && loadout === null && putAway !== csdm?.spawns;
  const csdmKeys = csdm ? { screen: loadout, quick, kept: guns } : null;

  const admin = hasAdmins ? role : null;
  const war3Keys = war3 ? { race: war3.race, level: war3.level } : null;
  const raceKey = raceMenu?.races[raceFocus]?.key ?? null;
  const context = useRef<KeyContext>({
    menu,
    buy,
    team,
    rules: DEFAULT_RULES,
    buyZone,
    preview,
    grenade,
    voteKick,
    admin,
    csdm: csdmKeys,
    war3: war3Keys,
    raceKey,
  });
  context.current = {
    menu,
    buy,
    team,
    rules: DEFAULT_RULES,
    buyZone,
    preview,
    grenade,
    voteKick,
    admin,
    csdm: csdmKeys,
    war3: war3Keys,
    raceKey,
  };
  const csdmRef = useRef({ spawns: csdm?.spawns ?? 0, onGuns });
  csdmRef.current = { spawns: csdm?.spawns ?? 0, onGuns };
  const pauseRef = useRef({ paused, onPause, onResume });
  pauseRef.current = { paused, onPause, onResume };
  // The FPS counter's last toggle, for its note; the key handler reads the counter's state through a ref.
  const [fpsToggle, setFpsToggle] = useState<FpsToggle | null>(null);
  const fpsRef = useRef({ fps, onFps });
  fpsRef.current = { fps, onFps };

  const run = useCallback((commands: readonly string[]) => commands.forEach((c) => link.command(c)), [link]);

  const step = useCallback(
    (next: BarStep) => {
      const was = barRef.current;
      barRef.current = next.bar;
      setBar(next.bar);
      if (next.commands?.length) {
        run(next.commands);
        if (next.bar.open) setTimeout(() => link.command(LIST_COMMAND), LIST_AFTER_MS);
      }
      if (was.open && !next.bar.open) pauseRef.current.onResume();
    },
    [link, run],
  );

  const toChat = useCallback((next: { audience: ChatAudience; text: string } | null) => {
    const was = chatRef.current;
    chatRef.current = next;
    setChat(next);
    if (was && !next) pauseRef.current.onResume();
  }, []);

  const openAdmin = useCallback(() => {
    const role = store.get().admin?.role ?? "none";
    step({ bar: openBar(barRef.current, role), take: true });
    setScores(false);
    setBuy((b) => (b.open ? { open: false, first: null } : b));
    if (role !== "none") link.command(LIST_COMMAND);
  }, [link, step, store]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // The game's console never opens: its key reaches the game in no state, and only its press does anything here.
      const code = isConsoleKey(e.code, e.key) ? "Backquote" : e.code;
      if (code === "Backquote" && (e.type !== "keydown" || pauseRef.current.paused)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }
      if (pauseRef.current.paused) {
        const esc = pauseEsc(e.code, e.type, e.repeat);
        if (esc) {
          e.preventDefault();
          e.stopImmediatePropagation();
          if (esc === "toggle") pauseRef.current.onPause();
        }
        return;
      }
      if (barRef.current.open) {
        // Key ups go on to the game, so a key held as the bar opened is let go.
        if (e.type === "keyup") return;
        e.stopImmediatePropagation();
        if (e.type !== "keydown") return;
        const box = e.target instanceof HTMLInputElement ? e.target : null;
        const s = store.get();
        const next = barKey(
          barRef.current,
          { code, key: e.key, shift: e.shiftKey, caretAtEnd: !box || box.selectionEnd === box.value.length },
          barView(s.admin, link.players?.read() ?? [], s.players),
        );
        // Keys the bar doesn't take type in its box.
        if (next.take) e.preventDefault();
        // A key held down acts once: one kick, one level.
        const acts =
          next.commands !== undefined || !next.bar.open || next.bar.stack.length !== barRef.current.stack.length;
        if (e.repeat && acts) return;
        step(next);
        return;
      }
      const box = chatRef.current;
      if (box) {
        // Key ups go on to the game, so a key held as the box opened is let go; the rest type in the box.
        if (e.type === "keyup") return;
        e.stopImmediatePropagation();
        if (e.type !== "keydown") return;
        // While an input method composes a word, its Enter picks the word.
        const action = e.isComposing ? "type" : chatBoxKey(e.code);
        if (action === "type") return;
        e.preventDefault();
        if (e.repeat) return;
        if (action === "switch") toChat({ ...box, audience: box.audience === "all" ? "team" : "all" });
        else {
          const say = action === "send" ? sayCommand(box.text, box.audience) : null;
          if (say) run([say]);
          toChat(null);
        }
        return;
      }
      if (e.type === "keypress") return;
      const result = routeKey(code, e.type === "keydown", context.current, e.shiftKey);
      if (!result.take) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.repeat && e.code !== "Tab") return;
      if (result.scoreboard !== undefined) setScores(result.scoreboard);
      if (result.buy) setBuy(result.buy);
      if (result.preview) setPreview((p) => (p + result.preview! + 4) % 4);
      const races = raceRef.current;
      if (result.raceFocus && races) setRaceFocus((f) => moveFocus(races, f, result.raceFocus!));
      if (result.closeMenu) store.update(closeMenu);
      if (result.commands) run(result.commands);
      if (result.pause) pauseRef.current.onPause();
      if (result.admin) openAdmin();
      if (result.chat) {
        toChat({ audience: result.chat, text: "" });
        setScores(false);
      }
      if (result.fps) {
        const on = !fpsRef.current.fps;
        fpsRef.current.onFps(on);
        setFpsToggle({ on, at: Date.now() });
      }
      if (result.loadout !== undefined) setLoadout(result.loadout);
      if (result.quick === false) setPutAway(csdmRef.current.spawns);
      if (result.guns) {
        told.current = true;
        csdmRef.current.onGuns(result.guns);
      }
    };
    const onBlur = () => setScores(false);
    window.addEventListener("keydown", onKey, { capture: true });
    window.addEventListener("keypress", onKey, { capture: true });
    window.addEventListener("keyup", onKey, { capture: true });
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKey, { capture: true });
      window.removeEventListener("keypress", onKey, { capture: true });
      window.removeEventListener("keyup", onKey, { capture: true });
      window.removeEventListener("blur", onBlur);
    };
  }, [link, openAdmin, run, step, store, toChat]);

  // Middle click is War3FT's ultimate, while the game has the mouse. The game never sees that button there, so a
  // player's own bind for it doesn't fire as well; held with the fire button, it still comes as its own mousedown.
  useEffect(() => {
    const onMouse = (e: MouseEvent) => {
      if (!document.pointerLockElement) return;
      const commands = routeMouse(e.button, context.current);
      if (!commands) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.type === "mousedown") run(commands);
    };
    const types = ["mousedown", "mouseup", "pointerdown", "pointerup", "auxclick"] as const;
    for (const type of types) window.addEventListener(type, onMouse, { capture: true });
    return () => {
      for (const type of types) window.removeEventListener(type, onMouse, { capture: true });
    };
  }, [run]);

  // Each race menu opens its film strip on the race the player changes to, else their own.
  useEffect(() => {
    if (raceMenu) setRaceFocus(firstFocus(raceMenu));
  }, [raceMenu]);

  // War3FT's shop menu, come while the buy screen is open (its 9 or 0, - or =, /shopmenu), shows as its category.
  useEffect(() => {
    if (war3Menu) setBuy((b) => (b.open ? { open: true, first: SHOP_KEYS[war3Menu.page] } : b));
  }, [war3Menu]);

  // The race menu, come while the buy screen is open, closes it: the picker has the keyboard.
  useEffect(() => {
    if (raceMenu) setBuy((b) => buyUnderRaceMenu(b, raceMenu));
  }, [raceMenu]);

  // The Esc menu drops the line being typed; the menu has the keyboard.
  useEffect(() => {
    if (!paused || !chatRef.current) return;
    chatRef.current = null;
    setChat(null);
  }, [paused]);

  // The Esc menu's Admin menu tile.
  const asked = useRef(adminAsk);
  useEffect(() => {
    if (adminAsk === asked.current) return;
    asked.current = adminAsk;
    openAdmin();
  }, [adminAsk, openAdmin]);

  // A click on the game, with the mouse free, goes back to it: the bar closes, and the click takes the mouse. (With the
  // mouse taken, clicks are the game's own, and the bar stays.)
  useEffect(() => {
    if (!bar.open) return;
    const onDown = (e: PointerEvent) => {
      if (document.pointerLockElement || (e.target instanceof Element && e.target.closest("[data-admin-bar]"))) return;
      step({ bar: { ...barRef.current, open: false }, take: true });
    };
    window.addEventListener("pointerdown", onDown, { capture: true });
    return () => window.removeEventListener("pointerdown", onDown, { capture: true });
  }, [bar.open, step]);

  // While the scoreboard shows, the game holds its score button, so the server sends everyone's pings (scoreButton.ts).
  // Whatever closes the scoreboard (Tab let go, the window left, the chat or the bar opened) lets the button go.
  useEffect(() => (scores ? holdScoreButton((text) => link.command(text)) : undefined), [scores, link]);

  // While the bar is open, its lists keep up with players who come and go.
  useEffect(() => {
    if (!bar.open || role === "none") return;
    const again = setInterval(() => link.command(LIST_COMMAND), LIST_EVERY_MS);
    return () => clearInterval(again);
  }, [bar.open, role, link]);

  // A role lost while the bar is open closes it; one gained (an invite code taken) turns the code box into the bar.
  useEffect(() => {
    const open = barRef.current;
    if (!open.open) return;
    const root = open.stack[0]?.kind;
    if (role === "none" && root !== "code") step({ bar: { ...open, open: false }, take: true });
    if (role !== "none" && root === "code") openAdmin();
  }, [role, step, openAdmin]);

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

  // Each spawn on CSDM: the kept guns go to the plugin the first time, or the loadout screen opens to choose some.
  const spawned = useRef(0);
  useEffect(() => {
    if (!csdm || csdm.spawns === spawned.current) return;
    spawned.current = csdm.spawns;
    const next = onSpawn(told.current, guns);
    if (next.command) {
      told.current = true;
      link.command(next.command);
    }
    if (next.open) setLoadout(openLoadout(guns));
  }, [csdm, guns, link]);

  // Dying closes the loadout screen; the guns chosen come with the next spawn.
  useEffect(() => {
    if (!alive) setLoadout(null);
  }, [alive]);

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
  // A click on a buy screen category: War3FT's shops ask War3FT for their menu, and leaving one closes its menu.
  const chooseCategory = (first: number | null) => {
    const page = shopPageOf(first);
    if (page) run([SHOP_COMMANDS[page]]);
    else if (shopPageOf(buy.first)) store.update(closeMenu);
    setBuy({ open: true, first });
  };
  // A War3FT item clicked in the buy screen: its number in War3FT's menu.
  const buyShopItem = (key: number) => {
    run([`menuselect ${key}`]);
    setBuy({ open: false, first: null });
    store.update(closeMenu);
  };
  const shopPage = shopPageOf(buy.first);
  // A click in the loadout screen, as its keys do.
  const loadoutStep = ({ screen, take }: LoadoutKey) => {
    setLoadout(screen);
    if (!take) return;
    told.current = true;
    run([gunsCommand(take)]);
    onGuns(take);
  };

  return (
    <div ref={overlay} className={css.overlay}>
      <Hud
        store={store}
        me={me}
        players={link.players}
        customAmmo={link.customAmmo}
        pictures={link}
        portraits={portraits}
        command={(text) => run([text])}
        onAdmin={openAdmin}
        adminOpen={bar.open}
        view={link.view}
        radar={radar}
        tv={tv}
        frames={link.frames}
        fps={fps}
        fpsToggle={fpsToggle}
        chatBox={
          chat ? { ...chat, team, onText: (text) => chatRef.current && toChat({ ...chatRef.current, text }) } : null
        }
      />
      {menu?.kind === "game" && menu.screen === "team" && <TeamPicker store={store} keys={menu.keys} pick={pick} />}
      {menu?.kind === "game" && menu.screen === "skin" && team && (
        <SkinPicker link={link} team={team} preview={preview} onPreview={setPreview} pick={pick} />
      )}
      {menu?.kind === "text" &&
        (menu.radio ? (
          <RadioCard
            radio={menu.radio}
            menu={menu.menu}
            keys={menu.keys}
            pick={pick}
            run={(command) => run([command])}
          />
        ) : shop ? (
          <ZombieShop
            shop={shop}
            keys={menu.keys}
            packs={packs ?? 0}
            pictures={link}
            myModel={link.players?.read().find((p) => p.me)?.model}
            pick={pick}
          />
        ) : raceMenu ? (
          <RacePicker
            menu={raceMenu}
            keys={menu.keys}
            focus={raceFocus}
            portraits={portraits}
            onFocus={setRaceFocus}
            pick={pick}
          />
        ) : war3Menu ? (
          // With the buy screen open, War3FT's shop is its category; alone, it stands in the same place.
          !buy.open && <War3ShopAlone store={store} shop={war3Menu} buy={pick} />
        ) : (
          <TextMenu menu={menu.menu} keys={menu.keys} pick={pick} />
        ))}
      {buy.open && team && (
        <BuyScreen
          store={store}
          pictures={link}
          team={team}
          rules={DEFAULT_RULES}
          first={buy.first}
          choose={chooseCategory}
          buy={buyItem}
          war3={
            war3Keys && {
              status: war3,
              shop: shopPage ? (war3Menu?.page === shopPage ? war3Menu : shopFor(shopPage, war3)) : null,
              buy: buyShopItem,
            }
          }
        />
      )}
      {loadout && (
        <LoadoutScreen
          pictures={link}
          screen={loadout}
          portraits={portraits}
          immediate={immediate}
          step={loadoutStep}
        />
      )}
      {quick && csdm && (
        <QuickBar
          guns={guns}
          change={() => {
            setPutAway(csdm.spawns);
            setLoadout(openLoadout(guns));
          }}
        />
      )}
      {scores && (
        <Scoreboard store={store} portraits={portraits} players={link.players} serverName={serverName} map={map} />
      )}
      {bar.open && <AdminBar store={store} players={link.players} bar={bar} onStep={step} />}
    </div>
  );
}
