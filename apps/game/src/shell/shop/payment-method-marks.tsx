import { Icon } from "@/ui/design-system/icon";
import type { IconMeaning } from "@/ui/design-system/icon-meaning";

import type { PaymentMethodKey } from "./fragment-payment";

const METHOD_MARKS = {
  stripe: ["brand-card"],
  starknet: ["strk"],
  wallet: ["brand-eth", "brand-sol"],
} as const satisfies Record<PaymentMethodKey, readonly IconMeaning[]>;

export const PaymentMethodMarks = ({ method, size }: { method: PaymentMethodKey; size: number }) => (
  <span className="shop-rail__marks">
    {METHOD_MARKS[method].map((mark) => (
      <Icon key={mark} name={mark} size={size} />
    ))}
  </span>
);
