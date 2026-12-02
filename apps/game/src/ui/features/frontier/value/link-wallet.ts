import { LINK_WALLET_FOR_LORDS, linkWalletBy } from "@/ui/design-system/kit/words";
import { formatMoment, validUnixSeconds } from "@bibliothecadao/types";
import { PAYOUT_WALLET_CHANGE_SECONDS } from "@realms-world/value-ledger/payout-wallet";

export const linkWalletLine = (deadline: number | undefined, endsAt: number | undefined, now: number): string => {
  const validDeadline = validUnixSeconds(deadline);
  const validEndsAt = validUnixSeconds(endsAt);
  return validDeadline !== null && validEndsAt !== null && now >= validEndsAt
    ? linkWalletBy(formatMoment(validDeadline - PAYOUT_WALLET_CHANGE_SECONDS, now))
    : LINK_WALLET_FOR_LORDS;
};
