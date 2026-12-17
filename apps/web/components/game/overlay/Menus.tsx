"use client";

// The screens that replace the game's menus, style B (glass): team picker, skin step, buy screen (with War3FT's shops
// as its categories 9 and 0 on War3FT servers: War3Shop) and AMX Mod X (or any plugin) text menus. Keys work as listed on screen (see lib/game/match/keys); a click does the same when the
// mouse is free.
import type { MatchLink } from "@/lib/game/match/attach";
import { AMMO_KEYS, AMMO_SHORTCUTS, type BuyRules, type BuyTeam, buyMenu, SKINS } from "@/lib/game/match/buy";
import { keyAllowed, keyLabel, type TextMenu as Parsed } from "@/lib/game/match/menu";
import type { Pictures } from "@/lib/game/model/pictures";
import type { MatchStore } from "@/lib/game/match/store";
import { useMatch } from "@/lib/game/match/useMatch";
import { war3SkillMenu } from "@/lib/game/match/war3Skills";
import type { War3Status } from "@/lib/game/match/war3";
import { SHOP_ITEMS, SHOP_KEYS, type ShopPage, type War3Shop } from "@/lib/game/match/war3Shop";
import { GameImage } from "./GamePictures";
import { ItemIcon } from "./war3Icons";
import { War3ShopPane } from "./War3Shop";
import css from "./Overlay.module.scss";
import war3Css from "./War3.module.scss";

const money = (n: number) => `$${n.toLocaleString("en-US")}`;

export function TeamPicker({ store, keys, pick }: { store: MatchStore; keys: number; pick: (key: number) => void }) {
  const counts = useMatch(store, (s) => {
    const c = { T: 0, CT: 0 };
    for (const p of Object.values(s.players)) if (p.team === "T" || p.team === "CT") c[p.team]++;
    return `${c.T}:${c.CT}`;
  })
    .split(":")
    .map(Number);
  const teams = useMatch(store, (s) => s.teams);
  const side = (key: number, team: "T" | "CT", name: string, players: number) => (
    <button
      type="button"
      className={`${css.side} ${team === "CT" ? css.ctSide : ""}`}
      disabled={!keyAllowed(keys, key)}
      onClick={() => pick(key)}
    >
      <kbd>{key}</kbd>
      <b className={team === "T" ? css.t : css.ct}>{name}</b>
      <span style={{ opacity: 0.8 }}>
        {players} players · score {teams[team]}
      </span>
    </button>
  );
  return (
    <section aria-label="Choose a team">
      <div className={css.teamPick}>
        {side(1, "T", "Terrorists", counts[0] ?? 0)}
        {side(2, "CT", "Counter-Terrorists", counts[1] ?? 0)}
      </div>
      <div className={`${css.glass} ${css.centered} ${css.bar}`}>
        {keyAllowed(keys, 5) && (
          <button type="button" className={css.barButton} onClick={() => pick(5)}>
            <kbd>5</kbd> Auto-assign
          </button>
        )}
        {keyAllowed(keys, 6) && (
          <button type="button" className={css.barButton} onClick={() => pick(6)}>
            <kbd>6</kbd> Spectate
          </button>
        )}
        <span className={css.hint}>Esc closes</span>
      </div>
    </section>
  );
}

/**
 * Skin step, option B (design/skin-picker.html): a big portrait of the look being previewed, and the four looks
 * listed on the right. Pointing or the arrow keys preview; a number (or Enter, or a click) picks.
 */
export function SkinPicker({
  link,
  team,
  preview,
  onPreview,
  pick,
}: {
  link: MatchLink;
  team: BuyTeam;
  preview: number;
  onPreview: (index: number) => void;
  pick: (key: number) => void;
}) {
  const shown = SKINS[team][preview] ?? SKINS[team][0]!;
  const tone = team === "T" ? css.t : css.ct;
  return (
    <section className={`${css.showcase} ${team === "T" ? css.washT : css.washCt}`} aria-label="Choose your look">
      <div className={css.hero} aria-live="polite">
        <span className={css.heroPic}>
          <GameImage pictures={link} path={shown.image} alt="" />
        </span>
        <b className={tone}>{shown.name}</b>
        <span className={css.look}>{shown.look}</span>
      </div>
      <div className={`${css.glass} ${css.looks}`}>
        <span className={css.looksTitle}>
          <span className={tone}>{team === "T" ? "Terrorists" : "Counter-Terrorists"}</span> · choose your look
        </span>
        {SKINS[team].map((skin, i) => (
          <button
            key={skin.name}
            type="button"
            className={`${css.lookRow} ${i === preview ? css.on : ""}`}
            onMouseEnter={() => onPreview(i)}
            onFocus={() => onPreview(i)}
            onClick={() => pick(i + 1)}
          >
            <kbd>{i + 1}</kbd>
            <span className={css.thumb}>
              <GameImage pictures={link} path={skin.image} alt="" />
            </span>
            <span>
              <b>{skin.name}</b>
              <br />
              <span className={css.look}>{skin.look}</span>
            </span>
          </button>
        ))}
        <button type="button" className={`${css.lookRow} ${css.random}`} onClick={() => pick(5)}>
          <kbd>5</kbd>
          <span>Pick one for me</span>
        </button>
        <span className={css.looksHint}>↑↓ preview · Enter picks · Esc closes</span>
      </div>
    </section>
  );
}

/**
 * Buy screen, option B (design/buy-screen.html): the categories on the left, and the chosen one's items on the
 * right as large tiles. B, a category, an item: B 4 3 buys the team's main rifle.
 */
export function BuyScreen({
  store,
  pictures,
  team,
  rules,
  first,
  choose,
  buy,
  war3 = null,
}: {
  store: MatchStore;
  pictures: Pictures;
  team: BuyTeam;
  rules: BuyRules;
  first: number | null;
  choose: (key: number | null) => void;
  buy: (command: string) => void;
  /**
   * On War3FT servers: the player's race and items, the shop open as category 9 or 0 (War3FT's menu once it comes, its
   * prices until then), and how to buy from it, by the item's number in War3FT's menu. Null elsewhere.
   */
  war3?: { status: War3Status | null; shop: War3Shop | null; buy: (key: number) => void } | null;
}) {
  const cash = useMatch(store, (s) => s.hud.money);
  const groups = buyMenu(team, rules);
  const chosen = groups.find((g) => g.key === first);
  const shops: readonly ShopPage[] = war3 ? [1, 2] : [];
  return (
    <div className={css.buy}>
      <section className={`${css.glass} ${css.buyCats} ${shops.length > 0 ? css.buyCatsLong : ""}`} aria-label="Buy">
        <div className={css.head}>
          Buy<span className={css.money}>{money(cash)}</span>
        </div>
        {groups.map((g) => (
          <button
            key={g.key}
            type="button"
            className={`${css.cat} ${g.key === first ? css.on : ""}`}
            aria-pressed={g.key === first}
            onClick={() => choose(g.key === first ? null : g.key)}
          >
            <kbd>{g.key}</kbd>
            <span className={css.catPic}>
              <GameImage pictures={pictures} path={g.items[0]!.image} alt="" />
            </span>
            <span>{g.title}</span>
          </button>
        ))}
        {Object.entries(AMMO_KEYS).map(([k, a]) => (
          <button key={k} type="button" className={css.cat} onClick={() => buy(a.command)}>
            <kbd>{k}</kbd>
            <span className={css.catPic} />
            <span>{a.name}</span>
          </button>
        ))}
        {shops.length > 0 && <span className={war3Css.railRule} aria-hidden="true" />}
        {shops.map((page) => {
          const key = SHOP_KEYS[page];
          return (
            <button
              key={key}
              type="button"
              className={`${css.cat} ${key === first ? css.on : ""}`}
              aria-pressed={key === first}
              onClick={() => choose(key === first ? null : key)}
            >
              <kbd>{keyLabel(key)}</kbd>
              <span className={`${css.catPic} ${war3Css.railIcon}`}>
                <ItemIcon item={SHOP_ITEMS[page][0]!.key} />
              </span>
              <span>War3 shop {page}</span>
            </button>
          );
        })}
        <p className={css.foot}>
          {Object.values(AMMO_SHORTCUTS).map((m) => (
            <kbd key={m.key}>{m.key}</kbd>
          ))}{" "}
          a magazine · F3 rebuy · F4 autobuy · Esc closes
        </p>
      </section>
      {war3?.shop && (first === SHOP_KEYS[1] || first === SHOP_KEYS[2]) && (
        <War3ShopPane shop={war3.shop} war3={war3.status} cash={cash} alone={false} buy={war3.buy} />
      )}
      {chosen && (
        <section className={`${css.glass} ${css.buyItems}`} aria-label={chosen.title}>
          <div className={css.head}>
            {chosen.key} · {chosen.title}
            <span className={css.hint}>press 1–{chosen.items.length}</span>
          </div>
          <div className={css.bigTiles}>
            {chosen.items.map((item) => (
              <button
                key={item.code}
                type="button"
                className={css.bigTile}
                disabled={item.price > cash}
                onClick={() => buy(item.command)}
              >
                <span className={css.bigPic}>
                  <GameImage pictures={pictures} path={item.image} alt="" />
                </span>
                <span className={css.name}>
                  <kbd>{item.code.slice(1)}</kbd>
                  {item.name}
                </span>
                <span className={css.price}>{money(item.price)}</span>
              </button>
            ))}
          </div>
          <p className={css.foot}>Backspace: categories</p>
        </section>
      )}
    </div>
  );
}

export function TextMenu({ menu, keys, pick }: { menu: Parsed; keys: number; pick: (key: number) => void }) {
  const skills = war3SkillMenu(menu, keys);
  if (skills)
    return (
      <section className={war3Css.skillPicker} aria-label="Choose a skill">
        <header>
          Choose a skill
          <button type="button" disabled={!keyAllowed(keys, 10)} onClick={() => pick(10)}>
            <kbd>0</kbd> Later
          </button>
        </header>
        {skills.map(({ key, name, effect, rank, disabled }) => (
          <button type="button" key={key} disabled={disabled} onClick={() => pick(key)}>
            <kbd>{key}</kbd>
            <b>{name}</b>
            <em>{disabled ? "Locked" : rank}</em>
            <small>{effect}</small>
          </button>
        ))}
      </section>
    );
  return (
    <section className={`${css.glass} ${css.menu}`} aria-label={menu.title || "Menu"}>
      {menu.title && <b>{menu.title}</b>}
      <div className={css.items}>
        {menu.items.map((item) => (
          <div key={item.key} style={{ display: "contents" }}>
            {item.section && <span className={css.section}>{item.section}</span>}
            <button
              type="button"
              className={css.item}
              disabled={item.disabled || !keyAllowed(keys, item.key)}
              onClick={() => pick(item.key)}
            >
              <kbd>{keyLabel(item.key)}</kbd>
              {item.label}
            </button>
          </div>
        ))}
      </div>
      {menu.notes.length > 0 && <p className={css.notes}>{menu.notes.join(" ")}</p>}
    </section>
  );
}
