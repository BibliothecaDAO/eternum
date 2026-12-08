import { LAYERSWAP_WALLET_FAMILIES, type LayerswapWalletFamily } from "@realms-world/chain";

import { Icon } from "@/ui/design-system/icon";
import type { IconMeaning } from "@/ui/design-system/icon-meaning";

import type { PaymentMethodKey } from "./fragment-payment";

export const WALLET_FAMILY_MARKS = {
  evm: "brand-eth",
  solana: "brand-sol",
} as const satisfies Record<LayerswapWalletFamily, IconMeaning>;

const METHOD_MARKS = {
  stripe: { marks: ["brand-card", "brand-apple-pay", "brand-google-pay"], brands: true },
  starknet: { marks: ["strk"], brands: false },
  wallet: { marks: LAYERSWAP_WALLET_FAMILIES.map((family) => WALLET_FAMILY_MARKS[family]), brands: false },
} as const satisfies Record<PaymentMethodKey, { marks: readonly IconMeaning[]; brands: boolean }>;

export const PaymentMethodMarks = ({ method, size }: { method: PaymentMethodKey; size: number }) => {
  const { marks, brands } = METHOD_MARKS[method];
  return (
    <span className="shop-rail__marks" data-brand-marks={brands || undefined}>
      {marks.map((mark) => (
        <Icon key={mark} name={mark} size={size} />
      ))}
    </span>
  );
};
