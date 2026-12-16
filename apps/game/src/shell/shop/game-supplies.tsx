import { SHOP_ITEM_PRICE, type ShopItemKind } from "@bibliothecadao/eternum/game-client";

import { shopItemMeaning } from "@/ui/design-system/domain-icon-meaning";
import { Icon } from "@/ui/design-system/icon";
import { words } from "@/ui/design-system/kit/words";
import { PriceFigure } from "@/ui/features/frontier/shop/shop-offers";

export const GameSupplies = ({ items }: { items: readonly ShopItemKind[] }) => (
  <section data-shop-supplies="" className="app-well shop-code-well w-full gap-2.5 p-3.5 text-left">
    <span className="text-app-strong text-app-ink" data-shop-supplies-heading="">
      {words.shop.gameSupplies}
    </span>
    <ul className="shop-supplies">
      {items.map((kind) => (
        <li key={kind} data-shop-supply={kind} className="shop-supplies__row">
          <Icon name={shopItemMeaning(kind)} size={32} />
          <span className="shop-supplies__name">{words.shop.items[kind].name}</span>
          <PriceFigure price={{ fragments: SHOP_ITEM_PRICE[kind] }} />
        </li>
      ))}
    </ul>
  </section>
);
