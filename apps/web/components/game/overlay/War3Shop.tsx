"use client";

// One of War3FT's two shops as the buy screen's items (design/war3-shop-races.html, option 2A): each item's picture,
// what it does, its price, and whether the player owns it or can't afford it. It is the buy screen's categories 9 and 0,
// and stands alone, in the same place, when War3FT opens it outside the buy screen (- and =, or /shopmenu).
import type { MatchStore } from "@/lib/game/match/store";
import { useMatch } from "@/lib/game/match/useMatch";
import type { War3Status } from "@/lib/game/match/war3";
import { owned, SHOP_KEYS, type War3Shop } from "@/lib/game/match/war3Shop";
import { keyLabel } from "@/lib/game/match/menu";
import { ItemIcon } from "./war3Icons";
import overlay from "./Overlay.module.scss";
import css from "./War3.module.scss";

const money = (n: number) => `$${n.toLocaleString("en-US")}`;

export function War3ShopPane({
  shop,
  war3,
  cash,
  alone,
  buy,
}: {
  shop: War3Shop;
  war3: War3Status | null;
  cash: number;
  /** Shown without the buy screen: it says the money, and Esc closes it. */
  alone: boolean;
  /** Buys the item with this number in War3FT's menu. */
  buy: (key: number) => void;
}) {
  const title = `War3 shop ${shop.page}`;
  return (
    <section className={`${overlay.glass} ${overlay.buyItems}`} aria-label={title}>
      <div className={overlay.head}>
        {keyLabel(SHOP_KEYS[shop.page])} · {title}
        <span className={overlay.hint}>press 1–{shop.offers.length}</span>
        {alone && <span className={overlay.money}>{money(cash)}</span>}
      </div>
      <div className={css.shopTiles}>
        {shop.offers.map((offer) => {
          const have = owned(war3, offer.item.key);
          // War3FT sells another charge of a necklace, helm or ring, and nothing else twice.
          const charges = war3?.items.find((i) => i.key === offer.item.key)?.charges;
          const kept = have > 0 && charges === undefined;
          return (
            <button
              key={offer.key}
              type="button"
              className={`${css.shopTile} ${have > 0 ? css.owned : ""}`}
              disabled={offer.disabled || kept || offer.price > cash}
              onClick={() => buy(offer.key)}
            >
              <span className={css.shopIcon}>
                <ItemIcon item={offer.item.key} />
              </span>
              <span className={css.shopName}>
                <kbd>{offer.key}</kbd>
                {offer.item.name}
              </span>
              <span className={css.shopAbout}>{offer.item.about}</span>
              <span className={css.shopPrice}>
                {money(offer.price)}
                {have > 0 && <span className={css.ownedTag}>{charges === undefined ? "Owned" : `Owned ×${have}`}</span>}
              </span>
            </button>
          );
        })}
      </div>
      <p className={overlay.foot}>
        <kbd>-</kbd> shop 1 · <kbd>=</kbd> shop 2 · {alone ? "Esc closes" : "Backspace: categories"}
      </p>
    </section>
  );
}

/** War3FT's shop opened outside the buy screen: the buy screen's items column alone, with the money. */
export function War3ShopAlone({ store, shop, buy }: { store: MatchStore; shop: War3Shop; buy: (key: number) => void }) {
  const cash = useMatch(store, (s) => s.hud.money);
  const war3 = useMatch(store, (s) => s.war3);
  return (
    <div className={`${overlay.buy} ${css.shopAlone}`}>
      <War3ShopPane shop={shop} war3={war3} cash={cash} alone buy={buy} />
    </div>
  );
}
