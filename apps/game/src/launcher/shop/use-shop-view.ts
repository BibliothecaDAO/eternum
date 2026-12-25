import { type SHOP_PACKS, shopItemKindsFor, shopPacksOffered } from "@bibliothecadao/eternum/game-client";
import { useLocation, useNavigate } from "react-router-dom";

import type { SealCall } from "@/hooks/store/use-actions-in-flight";
import { allowsWebCheckout } from "@/runtime/distribution-channel";
import type { ShopOrder } from "@/shell/shop/fragments-route";
import type { MomentOffers } from "@/shell/shop/open-moment-packs";
import { type SealFragments, useSealFragments } from "@/shell/shop/seal-fragments";
import { SEAL_CALL_WORDS, sealSales } from "@/shell/shop/seal-sales";
import type { FragmentTill } from "@/shell/shop/shop-orders";
import { words } from "@/ui/design-system/kit/words";

import type { ShopOpening } from "./use-shop-opening";

export type ShopTab = keyof typeof words.shop.tabs;
export type PackId = keyof typeof SHOP_PACKS;
export type ShopView = ReturnType<typeof useShopView>;

interface ShopFacts extends FragmentTill {
  readonly state: "loading" | "unread" | "ready";
  readonly closedLine: string | null;
  readonly notice: string | null;
  readonly unread: ShopOpening["unread"];
  readonly season: number | null;
  readonly moments: { readonly data: MomentOffers | undefined; readonly isFirstRead: boolean };
  readonly questBonusPercent: number | null;
  readonly sellsNow: boolean;
  readonly hasPaid: boolean;
  readonly buy: (order: ShopOrder) => void;
}

const FIRST_TAB: ShopTab = "packs";

const isShopTab = (named: string): named is ShopTab => Object.hasOwn(words.shop.tabs, named);

const useShopTab = () => {
  const { hash, search } = useLocation();
  const navigate = useNavigate();
  const named = hash.slice(1);
  return {
    tab: isShopTab(named) ? named : FIRST_TAB,
    chooseTab: (tab: ShopTab) => navigate({ search, hash: tab }, { replace: true }),
  };
};

export const useShopView = (facts: ShopFacts) => {
  const { tab, chooseTab } = useShopTab();
  const { game, holdings, season } = facts;
  const moments = facts.moments.data;
  const spend = useSealFragments(facts);
  const sellsInDollars = allowsWebCheckout();
  const canBuyNow = sellsInDollars && facts.sellsNow;
  const gameId = game?.gameId ?? null;
  return {
    state: facts.state === "ready" && facts.moments.isFirstRead ? "loading" : facts.state,
    closedLine: facts.closedLine,
    tab: sellsInDollars ? tab : FIRST_TAB,
    chooseTab,
    packs: [...(moments?.open ?? []), ...shopPacksOffered(season, gameId)],
    closedPacks: (canBuyNow && moments?.closed) || [],
    gift: canBuyNow && moments?.owesGift ? { isPaid: facts.hasPaid } : null,
    items: shopItemKindsFor(season, gameId),
    itemsHeld: holdings.items,
    owned: { seal: holdings.seal, welcome: holdings.welcome },
    questBonusPercent: facts.questBonusPercent,
    sellsInDollars,
    canBuyNow,
    buy: facts.buy,
    sales: sealSales({
      held: holdings.seal,
      me: sealCallOf(spend, "buy_seal"),
      gift: sealCallOf(spend, "buy_gift_seal"),
      dollars: sellsInDollars,
    }),
    sealFailure: spend?.failed ? SEAL_CALL_WORDS[spend.failed].failed : null,
    fragments: holdings.fragments ?? 0,
    buyItem: holdings.sold.has("BuyItem") ? facts.send : null,
    notice: facts.notice,
    unread: facts.unread,
  };
};

export const packOrder = ({ owned }: ShopView, packId: PackId): ShopOrder => ({
  kind: "pack",
  packId,
  ...(packId === "Welcome" && owned.welcome && { gift: true as const }),
});

export const isSealSold = ({ sales, canBuyNow }: ShopView): boolean => {
  const sale = sales.me ?? sales.gift;
  return sale !== null && (canBuyNow || sale.spend !== null);
};

const sealCallOf = (spend: SealFragments | null, call: SealCall) => ({
  spend: spend?.sold(call) ? () => spend.buy(call) : null,
  busy: spend?.sending ? SEAL_CALL_WORDS[spend.sending].busy : null,
});
