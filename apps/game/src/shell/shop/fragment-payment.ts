import { IdentityRequestError, type ShopPaymentMethods } from "@realms-world/identity";
import { isAllowedEvmPaymentChain, isAllowedSolanaPaymentCluster } from "@realms-world/chain";
import { FRAGMENT_CENTS } from "@bibliothecadao/types";
import { directShopTargetCents, nativeFragmentConstants } from "@bibliothecadao/eternum/game-client";

import { fragmentsArt, SEAL_ART_URL, shopPackArt, shopPackMeaning } from "@/ui/design-system/domain-icon-meaning";
import type { IconMeaning } from "@/ui/design-system/icon";
import { FRAGMENTS_PAGE_WORDS, SHOP_WORDS } from "@/ui/design-system/kit/words";
import { fragmentsItem, purchaseItems, type OfferItem } from "@/ui/features/frontier/value/shop-items";

import { useDirectory } from "../herald";
import type { DirectPurchaseTarget } from "./fragments-route";

export type PaymentRailKey = "stripe" | "starknet" | "evm" | "solana";
export type PaymentMethodKey = "stripe" | "starknet" | "wallet";
type ShopRefusal = keyof typeof FRAGMENTS_PAGE_WORDS.refused;

export interface ShopGameRef {
  readonly chainId: string;
  readonly gameId: number;
}

export const directTargetCents = directShopTargetCents;

export const cancelCheckoutLabel = (target?: DirectPurchaseTarget): string =>
  target ? FRAGMENTS_PAGE_WORDS.goBack : FRAGMENTS_PAGE_WORDS.cancelCheckout;

export const purchaseSummary = (
  fragments: number,
  target?: DirectPurchaseTarget,
): { readonly cents: number; readonly label: string; readonly icon: IconMeaning } => {
  if (!target) {
    return {
      cents: fragments * FRAGMENT_CENTS,
      label: FRAGMENTS_PAGE_WORDS.pack(fragments),
      icon: fragments === nativeFragmentConstants.SEAL_FRAGMENTS ? "final-seal" : "fragment",
    };
  }
  if (target.kind === "seal") {
    return {
      cents: directTargetCents(target),
      label: FRAGMENTS_PAGE_WORDS.sealCardTitle,
      icon: "final-seal",
    };
  }
  return {
    cents: directTargetCents(target),
    label: SHOP_WORDS.packs[target.packId],
    icon: shopPackMeaning(target.packId),
  };
};

interface PurchaseShowcase {
  readonly art: string;
  readonly title: string;
  readonly revealTitle: string;
  readonly rewards: readonly OfferItem[];
}

export const purchaseShowcase = (
  fragments: number,
  target: DirectPurchaseTarget | undefined,
  questBonusPercent: number | null,
): PurchaseShowcase => {
  const title = purchaseSummary(fragments, target).label;
  if (!target)
    return {
      art: fragmentsArt(fragments),
      title,
      revealTitle: SHOP_WORDS.fragmentsAdded,
      rewards: [fragmentsItem(fragments)],
    };
  const rewards = purchaseItems(target, questBonusPercent);
  const art = target.kind === "seal" ? SEAL_ART_URL : shopPackArt(target.packId);
  if (target.gift) return { art, title: SHOP_WORDS.giftOf(title), revealTitle: SHOP_WORDS.giftReady, rewards };
  return {
    art,
    title,
    revealTitle: target.kind === "seal" ? SHOP_WORDS.sealYours : SHOP_WORDS.opened(title),
    rewards,
  };
};

export const useShopGameEntry = (game: ShopGameRef | null) => {
  const directory = useDirectory();
  return game
    ? directory.data?.games.find((listed) => listed.chainId === game.chainId && listed.game_id === game.gameId)
    : undefined;
};

const isShopRefusal = (code: string | undefined): code is ShopRefusal =>
  code !== undefined && code in FRAGMENTS_PAGE_WORDS.refused;

export const shopRefusalOf = (error: unknown): ShopRefusal | null =>
  error instanceof IdentityRequestError && isShopRefusal(error.code) ? error.code : null;

export const availableMethods = (methods: ShopPaymentMethods | undefined): PaymentMethodKey[] => {
  if (!methods) return ["starknet"];
  const offered: PaymentMethodKey[] = [];
  if (methods.stripe?.publishableKey) offered.push("stripe");
  if (methods.starknet) offered.push("starknet");
  const chains = otherWalletChainsOf(methods);
  if (chains.ethereum || chains.solana) offered.push("wallet");
  return offered;
};

export const otherWalletChainsOf = (methods: ShopPaymentMethods | undefined) => ({
  ethereum: methods !== undefined && isWalletRailOffered(methods, "evm"),
  solana: methods !== undefined && isWalletRailOffered(methods, "solana"),
});

export const isWalletRailOffered = (methods: ShopPaymentMethods, family: "evm" | "solana"): boolean => {
  if (methods.layerswap?.families.includes(family)) return true;
  if (family === "evm") return Boolean(methods.evm && isAllowedEvmPaymentChain(methods.evm.chainId));
  return Boolean(methods.solana && isAllowedSolanaPaymentCluster(methods.solana.cluster));
};
