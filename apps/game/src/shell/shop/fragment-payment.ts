import { IdentityRequestError, type FragmentPayment, type ShopPaymentMethods } from "@realms-world/identity";
import { isAllowedEvmPaymentChain, isAllowedSolanaPaymentCluster } from "@realms-world/chain";
import { FRAGMENT_CENTS } from "@bibliothecadao/types";
import { directShopTargetCents, nativeFragmentConstants } from "@bibliothecadao/eternum/game-client";

import { identityClient } from "@/hooks/context/identity-session";
import { shopPackMeaning } from "@/ui/design-system/domain-icon-meaning";
import type { IconMeaning } from "@/ui/design-system/icon";
import { FRAGMENTS_PAGE_WORDS, SHOP_WORDS } from "@/ui/design-system/kit/words";

import type { DirectPurchaseTarget } from "./fragments-route";

const KEY = "realms.fragment-payment";

export type PaymentRailKey = "stripe" | "starknet" | "evm" | "solana";
type ShopRefusal = keyof typeof FRAGMENTS_PAGE_WORDS.refused;

export interface ShopGameRef {
  readonly chainId: string;
  readonly gameId: number;
}

export interface SentPayment {
  quoteId: string;
  hash: string;
  fragments: number;
  target?: DirectPurchaseTarget;
  rail?: PaymentRailKey;
}

export const directTargetCents = directShopTargetCents;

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

const isShopRefusal = (code: string | undefined): code is ShopRefusal =>
  code !== undefined && code in FRAGMENTS_PAGE_WORDS.refused;

export const shopRefusalOf = (error: unknown): ShopRefusal | null =>
  error instanceof IdentityRequestError && isShopRefusal(error.code) ? error.code : null;

export const availableRails = (methods: ShopPaymentMethods | undefined): PaymentRailKey[] => {
  if (!methods) return ["starknet"];
  const rails: PaymentRailKey[] = [];
  if (methods.stripe?.publishableKey) rails.push("stripe");
  if (methods.starknet) rails.push("starknet");
  if (methods.evm && isAllowedEvmPaymentChain(methods.evm.chainId)) rails.push("evm");
  if (methods.solana && isAllowedSolanaPaymentCluster(methods.solana.cluster)) rails.push("solana");
  return rails;
};

const keyOf = (account: string) => `${KEY}:${account}`;

export const sentPaymentOf = (account: string): SentPayment | null => {
  try {
    return JSON.parse(localStorage.getItem(keyOf(account)) ?? "null") as SentPayment | null;
  } catch {
    return null;
  }
};

export const rememberPayment = (account: string, payment: SentPayment) => {
  try {
    localStorage.setItem(keyOf(account), JSON.stringify(payment));
  } catch (error) {
    console.error("fragment_payment_not_kept", error);
  }
};

export const forgetPayment = (account: string) => {
  try {
    localStorage.removeItem(keyOf(account));
  } catch (error) {
    console.error("fragment_payment_not_forgotten", error);
  }
};

export const followPayment = async ({ quoteId, hash, rail = "starknet" }: SentPayment): Promise<FragmentPayment> => {
  if (rail === "stripe") return identityClient.stripePayment(hash);
  if (rail === "evm" || rail === "solana") {
    try {
      return await identityClient.externalPayment(hash);
    } catch (error) {
      if (error instanceof IdentityRequestError && error.code === "unknown_payment")
        return identityClient.payExternalPayment(quoteId, hash);
      throw error;
    }
  }
  try {
    return await identityClient.fragmentPayment(hash);
  } catch (error) {
    if (error instanceof IdentityRequestError && error.code === "unknown_payment")
      return identityClient.payFragments(quoteId, hash);
    throw error;
  }
};
