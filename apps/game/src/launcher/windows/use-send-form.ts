import { isSameStarknetAddress } from "@realms-world/identity";
import type { MainnetToken } from "@realms-world/chain";
import { useState } from "react";

import { decimalsOf, type Holding, symbolOf } from "@/shell/profile/wallet-holdings";
import { tokenTextOf, tokenUnitsOf, transferCall } from "@/shell/value/ledger";
import { shortAddress } from "@/ui/design-system/kit/address";
import { words } from "@/ui/design-system/kit/words";

const FIRST_TOKEN: MainnetToken = "lords";

export const useSendForm = (self: string, holdings: readonly Holding[]) => {
  const [chosen, setChosen] = useState<MainnetToken | null>(null);
  const [to, setTo] = useState("");
  const [amount, setAmount] = useState("");
  const held = holdings.filter(({ balance }) => balance > 0n);
  const first = held.find(({ key }) => key === FIRST_TOKEN) ?? held[0];
  const holding = chosen === null ? first : held.find(({ key }) => key === chosen);
  const units = holding && tokenUnitsOf(amount, decimalsOf(holding));
  const amountFits = holding !== undefined && units != null && units > 0n && units <= holding.balance;
  const refusal = recipientRefusalOf(to, self);
  const setAmountIn = (token: Holding | undefined, typed: string) => {
    if (token) setChosen(token.key);
    setAmount(typed);
  };
  return {
    held,
    holding,
    to,
    amount,
    toError: to === "" ? undefined : (refusal ?? undefined),
    amountError: amount === "" || amountFits ? null : words.wallet.notAnAmount,
    review: refusal === null && amountFits ? sendReviewOf(holding, to.trim(), amount.trim(), units) : null,
    typeTo: setTo,
    typeAmount: (typed: string) => setAmountIn(holding, typed),
    most: holding ? () => setAmountIn(holding, tokenTextOf(holding.balance, decimalsOf(holding))) : null,
    choose: (key: MainnetToken) => {
      setChosen(key);
      setAmount("");
    },
  };
};

export type SendReview = ReturnType<typeof sendReviewOf>;

const sendReviewOf = (holding: Holding, to: string, amount: string, units: bigint) => ({
  title: words.wallet.sendTitle(symbolOf(holding)),
  line: words.wallet.sendLine(amount, symbolOf(holding), shortAddress(to)),
  calls: [transferCall(holding.address, to, units)],
});

const recipientRefusalOf = (to: string, self: string): string | null => {
  if (!isStarknetAddress(to)) return words.wallet.notAnAddress;
  return isSameStarknetAddress(to.trim(), self) ? words.wallet.ownAddress : null;
};

const isStarknetAddress = (typed: string): boolean => {
  const value = typed.trim();
  return /^0x[0-9a-fA-F]{1,64}$/.test(value) && BigInt(value) > 0n && BigInt(value) < 2n ** 251n;
};
