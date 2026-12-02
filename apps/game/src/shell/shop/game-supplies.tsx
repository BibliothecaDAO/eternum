import { SHOP_ITEM_KINDS, SHOP_ITEM_PRICE } from "@bibliothecadao/eternum/game-client";

import { shopItemMeaning } from "@/ui/design-system/domain-icon-meaning";
import { Icon } from "@/ui/design-system/icon";
import { SHOP_WORDS } from "@/ui/design-system/kit/words";
import { PriceFigure } from "@/ui/features/frontier/shop/shop-offers";

export const GameSupplies = () => (
  <section data-shop-supplies="" className="app-well shop-code-well w-full gap-2.5 p-3.5 text-left">
    <span className="text-app-strong text-app-ink" data-shop-supplies-heading="">
      {SHOP_WORDS.gameSupplies}
    </span>
    <ul className="shop-supplies">
      {SHOP_ITEM_KINDS.map((kind) => (
        <li key={kind} data-shop-supply={kind} className="shop-supplies__row">
          <Icon name={shopItemMeaning(kind)} size={32} />
          <span className="shop-supplies__name">{SHOP_WORDS.items[kind].name}</span>
          <PriceFigure price={{ fragments: SHOP_ITEM_PRICE[kind] }} />
        </li>
      ))}
    </ul>
  </section>
);
