import { words } from "@/ui/design-system/kit/words";

import { tokenBalanceTextOf, tokenNeededTextOf } from "../value/ledger";
import type { EvmFundsShortError } from "./evm-wallet";

export const evmShortfallLine = ({ short, symbol, decimals, needed, held }: EvmFundsShortError["shortfall"]) => {
  const neededText = tokenNeededTextOf(needed, decimals);
  const heldText = tokenBalanceTextOf(held, decimals);
  return short === "payment"
    ? words.fragmentsPage.evmPaymentShort(symbol, neededText, heldText)
    : words.fragmentsPage.evmFeeShort(symbol, neededText, heldText);
};
