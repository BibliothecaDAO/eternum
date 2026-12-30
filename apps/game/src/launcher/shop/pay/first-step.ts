import { useControllerWallet } from "@/hooks/context/controller-wallet";
import type { Paying, ShopCheckout, StarknetPayer } from "@/shell/shop/use-shop-checkout";
import type { PayerKey, PayerSource, usePayer } from "@/shell/value/use-payer";
import { words } from "@/ui/design-system/kit/words";

const PAYER_NAMES = {
  get realms() {
    return words.wallet.realmsWallet;
  },
  get payout() {
    return words.wallet.starknetWallet;
  },
} as const satisfies Record<PayerKey, string>;

export const starknetPayerOf = ({ key, address }: PayerSource): StarknetPayer => ({
  address,
  name: PAYER_NAMES[key],
  passkey: key === "realms",
});

export const useShopWallets = ({ sources, payer, failed, retry }: ReturnType<typeof usePayer>) => {
  const linked = sources.find(({ key }) => key === "payout");
  const controller = useControllerWallet(linked?.address ?? null);
  return {
    sources: controller === false ? sources : sources.filter(({ key }) => key !== "payout"),
    pending: !failed && (payer === undefined || controller === undefined),
    controller,
    failed,
    retry,
  };
};

export const firstStepOf = (
  { paying, methods, methodsPending }: Pick<ShopCheckout, "paying" | "methods" | "methodsPending">,
  { pending, sources }: ReturnType<typeof useShopWallets>,
): Paying => {
  if (paying && paying.rail !== "first") return paying;
  if (methodsPending) return { rail: "first" };
  if (methods?.stripe || methods?.starknet === false) return { rail: "choose" };
  if (pending) return { rail: "first" };
  const known = sources[0];
  return known ? { rail: "starknet", from: starknetPayerOf(known) } : { rail: "choose" };
};
