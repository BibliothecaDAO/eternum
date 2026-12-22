import type { Paying, ShopCheckout, StarknetPayer } from "@/shell/shop/use-shop-checkout";
import type { PayerKey, PayerSource, usePayer } from "@/shell/value/use-payer";
import { words } from "@/ui/design-system/kit/words";

const PAYER_NAMES = {
  realms: words.wallet.realmsWallet,
  payout: words.wallet.starknetWallet,
} as const satisfies Record<PayerKey, string>;

export const starknetPayerOf = ({ key, address }: PayerSource): StarknetPayer => ({
  address,
  name: PAYER_NAMES[key],
  passkey: key === "realms",
});

export const firstStepOf = (
  { paying, methods, methodsPending }: Pick<ShopCheckout, "paying" | "methods" | "methodsPending">,
  { payer, failed, sources }: Pick<ReturnType<typeof usePayer>, "payer" | "failed" | "sources">,
): Paying => {
  if (paying && paying.rail !== "first") return paying;
  if (methodsPending) return { rail: "first" };
  if (methods?.stripe || methods?.starknet === false) return { rail: "choose" };
  if (payer === undefined && !failed) return { rail: "first" };
  const known = sources[0];
  return known ? { rail: "starknet", from: starknetPayerOf(known) } : { rail: "choose" };
};
