import { packSavingsPercent, SHOP_PACKS } from "@bibliothecadao/eternum/game-client";
import { GIFT_ARCHER_SKIN } from "@bibliothecadao/types";
import { notice, TONE, TYPE } from "@/three/ui/ui-kit";
import { text, type UiBox } from "@/three/ui/ui-node";
import { shopPackArt, troopSkinMeaning } from "@/ui/design-system/domain-icon-meaning";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { purchaseItems } from "@/ui/features/frontier/value/shop-items";
import { packOrder, type ShopView, type PackId } from "./use-shop-view";

const holdsOf = (packId: PackId): string => {
  const { fragments, items, questBoostDays } = SHOP_PACKS[packId];
  const [only, another] = items;
  if (only && !another && fragments === 0 && questBoostDays === 0) return words.shop.itemDoes[only.kind];
  return words.shop.listed([
    ...(fragments > 0 ? [words.fragmentsPage.pack(fragments)] : []),
    ...items.map(({ kind, count }) => words.shop.itemTimes(kind, count)),
    ...(questBoostDays > 0 ? [words.shop.bonusOf(questBoostDays)] : []),
  ]);
};

export const packOffer = (view: ShopView, packId: PackId) => {
  const owned = packId === "Welcome" && view.owned.welcome;
  const percent = packSavingsPercent(packId);
  return {
    key: packId,
    pictureUrl: shopPackArt(packId),
    name: words.shop.packs[packId],
    holds: owned ? words.shop.giftNote : holdsOf(packId),
    note:
      packId === "Boon"
        ? words.shop.closesWithBoon
        : packId === "Welcome" && !owned && view.owned.seal
          ? words.shop.bonusHeld
          : undefined,
    saving: percent === null ? undefined : words.shop.saveBadge(percent),
    price: words.fragmentsPage.price(SHOP_PACKS[packId].cents),
    owned,
    buy: view.inDollars(packOrder(view, packId)),
  };
};

export const passBenefit = ({ owned, questBonusPercent }: ShopView): string => {
  if (owned.seal) return words.shop.giftNote;
  const [skins] = purchaseItems({ kind: "seal" }, questBonusPercent);
  return words.shop.listed([skins!.figure, words.shop.bonusOf(null)]);
};

export const giftLine = ({ isPaid }: NonNullable<ShopView["gift"]>, { phone }: { phone: boolean }): UiBox => {
  const { title, onItsWay, line } = words.shop.firstPurchase;
  const told = notice({
    face: "washed",
    tint: "gold",
    iconUrl: iconUrl(troopSkinMeaning(GIFT_ARCHER_SKIN), 128),
    title,
    line: text(isPaid ? onItsWay : line, phone ? TYPE.tile : TYPE.label, TONE.ink),
  });
  return { ...told, key: "gift", element: { tag: "div", attributes: { "data-shop-gift": "" } } };
};
