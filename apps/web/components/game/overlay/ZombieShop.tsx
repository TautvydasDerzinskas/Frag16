"use client";

// Zombie Plague's menus as a shop board (design/zombie-menus.html, option B): a centred glass board of cards, each
// with its picture, name, one line under it and its key in the corner. Items show their price in ammo packs and dim
// when you can't pay; classes show their model in a pose of their own and a bar against the toughest class's health;
// the main menu is a grid of tiles. Keys work as listed (lib/game/match/keys), and a click does the same.
import type { ModelLook, Pictures } from "@/lib/game/model/pictures";
import { playerModelPath } from "@/lib/game/model/pictures";
import { keyAllowed, keyLabel } from "@/lib/game/match/menu";
import type { Shop, ShopCard, ShopPicture } from "@/lib/game/match/zombieShop";
import { GameImage, ModelImage } from "./GamePictures";
import { PackIcon, ShopIconView } from "./zombieIcons";
import css from "./Overlay.module.scss";

const count = (n: number) => n.toLocaleString("en-US");
/** A class card's figure, in CSS pixels. */
const FIGURE = { width: 52, height: 70 };
/** Whose model a human class shows when we can't tell ours. */
const HUMAN_MODEL = "gsg9";

/** The class menu's note: ZP applies a new class the next time you turn or spawn. */
const NOTES: Partial<Record<Shop["kind"], string>> = {
  zombieClass: "Takes effect the next time you turn.",
  humanClass: "Takes effect the next time you spawn.",
};

function Picture({
  picture,
  pictures,
  myModel,
}: {
  picture: ShopPicture;
  pictures: Pictures;
  myModel: string | undefined;
}) {
  if (picture.kind === "icon")
    return (
      <span className={css.shopIcon}>
        <ShopIconView icon={picture.icon} />
      </span>
    );
  if (picture.kind === "image") {
    return (
      <span className={css.shopGun}>
        <GameImage pictures={pictures} path={picture.path} alt="" fallback={<ShopIconView icon="aim" />} />
      </span>
    );
  }
  const path = playerModelPath(picture.model ?? myModel ?? HUMAN_MODEL) ?? playerModelPath(HUMAN_MODEL)!;
  const look: ModelLook = {
    path,
    ...FIGURE,
    sequence: picture.sequence,
    ...(picture.frame === undefined ? {} : { frame: picture.frame }),
    ...(picture.blend === undefined ? {} : { blend: picture.blend }),
    ...(picture.held ? { held: picture.held } : {}),
  };
  const fallback = <ShopIconView icon={picture.model === null ? "human" : "zombie"} />;
  return (
    <span className={css.shopFigure}>
      <ModelImage pictures={pictures} look={look} alt="" fallback={fallback} />
    </span>
  );
}

function Card({
  card,
  shop,
  keys,
  packs,
  pictures,
  myModel,
  pick,
}: {
  card: ShopCard;
  shop: Shop;
  keys: number;
  packs: number;
  pictures: Pictures;
  myModel: string | undefined;
  pick: (key: number) => void;
}) {
  const short = card.cost !== undefined && card.cost > packs;
  const tile = shop.kind === "main";
  const classes = [
    css.shopCard,
    tile ? css.shopTile : "",
    card.picture.kind === "figure" ? css.shopClass : "",
    card.disabled || short ? css.shopOff : "",
  ];
  // A row ZP greys still goes to ZP, which says why you can't have it; only keys the menu refuses are disabled.
  return (
    <button
      type="button"
      className={classes.join(" ")}
      disabled={!keyAllowed(keys, card.key)}
      onClick={() => pick(card.key)}
      aria-label={[
        card.name,
        card.sub,
        card.cost !== undefined ? `${card.cost} ammo packs` : "",
        card.current ? "current class" : "",
      ]
        .filter(Boolean)
        .join(", ")}
    >
      <kbd>{keyLabel(card.key)}</kbd>
      <Picture picture={card.picture} pictures={pictures} myModel={myModel} />
      <span className={css.shopName}>
        {card.name}
        {card.current && <span className={css.shopCurrent}>CURRENT</span>}
      </span>
      {!tile && card.sub && <span className={css.shopSub}>{card.sub}</span>}
      {card.health !== undefined && shop.toughest && (
        <span className={css.shopHealth}>
          <span className={css.shopBar} aria-hidden="true">
            <b style={{ inlineSize: `${(card.health / shop.toughest) * 100}%` }} />
          </span>
          <small>{count(card.health)} HP</small>
        </span>
      )}
      {card.cost !== undefined && (
        <span className={`${css.shopPrice} ${short ? css.shopShort : ""}`}>
          <PackIcon />
          {card.cost}
        </span>
      )}
    </button>
  );
}

export function ZombieShop({
  shop,
  keys,
  packs,
  pictures,
  myModel,
  pick,
}: {
  shop: Shop;
  keys: number;
  /** Our ammo packs, to show what we can afford. */
  packs: number;
  pictures: Pictures;
  /** The model we wear, for human class portraits. */
  myModel: string | undefined;
  pick: (key: number) => void;
}) {
  const grid =
    shop.kind === "main"
      ? css.shopTiles
      : shop.kind === "zombieClass" || shop.kind === "humanClass"
        ? css.shopClasses
        : css.shopGrid;
  const note = NOTES[shop.kind] ?? (shop.page ? `Page ${shop.page}` : undefined);
  return (
    <section
      className={`${css.glass} ${css.shop} ${shop.kind === "humanClass" ? css.toneH : css.toneZ}`}
      aria-label={shop.title}
    >
      <div className={css.shopTop}>
        <b>{shop.title}</b>
        <span className={css.shopBalance}>
          <PackIcon />
          {count(packs)} packs
        </span>
      </div>
      <div className={grid}>
        {shop.cards.map((card) => (
          <Card
            key={card.key}
            card={card}
            shop={shop}
            keys={keys}
            packs={packs}
            pictures={pictures}
            myModel={myModel}
            pick={pick}
          />
        ))}
      </div>
      <div className={css.shopFoot}>
        <span>{note}</span>
        <span className={css.shopNav}>
          {shop.nav.map((n) => (
            <button
              key={n.key}
              type="button"
              className={css.shopNavButton}
              disabled={n.disabled || !keyAllowed(keys, n.key)}
              onClick={() => pick(n.key)}
            >
              <kbd>{keyLabel(n.key)}</kbd>
              {n.key === 10 ? "Close" : n.label}
            </button>
          ))}
        </span>
      </div>
    </section>
  );
}
