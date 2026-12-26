import { formatDate, formatExact } from "@bibliothecadao/types";
import { isSameStarknetAddress, type WalletStanding } from "@realms-world/identity";

import { useDefaultWallet } from "@/hooks/context/default-wallet";
import { useIdentitySession } from "@/hooks/context/identity-session";
import { payoutAddressOf } from "@/hooks/context/payout-wallet";
import { useWalletStanding } from "@/hooks/context/wallet-standing";
import { useCopy } from "@/hooks/use-copy";
import { opensThirdPartySignIn } from "@/runtime/distribution-channel";
import { useDirectory } from "@/shell/herald";
import { type GiftedSealCode, useGiftedSealCodes } from "@/shell/play/gifted-seal-codes";
import { useAccountHistory } from "@/shell/profile/account-history";
import {
  type AccountHistoryRow,
  creditRowsOf,
  type PurchaseRow,
  purchaseRowsOf,
} from "@/shell/profile/account-history-rows";
import { holdingsOf } from "@/shell/value/holdings-pill";
import { lordsTextOf } from "@/shell/value/ledger";
import { type SeasonRewardState, useCurrentSeasonReward } from "@/shell/value/season-reward-context";
import { useLordsBalance } from "@/shell/value/use-lords-balance";
import { usePayer } from "@/shell/value/use-payer";

import { words } from "@/ui/design-system/kit/words";

import { useReportedFailure } from "../windows/service-failure";

export type WalletLine = (AccountHistoryRow & { kind: "credit" }) | (PurchaseRow & { kind: "purchase" });

export interface PrizeWallet {
  name: string;
  address: string;
}

export interface BackupRow {
  wallet: string | null;
}

export interface HallWalletView {
  lords: string | null;
  fragments: string | null;
  hasWallet: boolean;
  prizesGoTo: PrizeWallet | null;
  backup: BackupRow | null;
  unread: (() => void) | null;
  reward: SeasonRewardState | null;
  lines: readonly WalletLine[] | null;
  linesUnread: (() => void) | null;
  gifts: readonly GiftedSealCode[];
  copying: ReturnType<typeof useCopy<string>>;
}

export const useHallWallet = (owner: string): HallWalletView => {
  const identity = useIdentitySession();
  const { payer, failed, retry } = usePayer();
  const { wallet: own } = useDefaultWallet();
  const linked = identity.status === "signed-in" ? payoutAddressOf(identity.session.user) : null;
  const { standing } = useWalletStanding();
  const { lords } = useLordsBalance(payer ?? null);
  const games = useDirectory().data?.games ?? [];
  const history = useAccountHistory(identity.status === "signed-in" ? owner : null);
  const gifts = useGiftedSealCodes(owner).data?.gifts ?? [];
  const reward = useCurrentSeasonReward();
  const copying = useCopy<string>();
  useReportedFailure("purchases", history.error);
  const fragments = holdingsOf(games, null)?.fragments ?? null;
  return {
    lords: lords === null ? null : lordsTextOf(lords),
    fragments: fragments === null ? null : formatExact(fragments),
    hasWallet: Boolean(linked ?? payer),
    prizesGoTo: linked ? { name: walletNameOf(linked, own?.address), address: linked } : null,
    backup: backupRowOf(standing),
    unread: failed ? retry : null,
    reward,
    lines: history.data
      ? [
          ...creditRowsOf(history.data, games).map((line) => ({
            ...line,
            detail: `${line.detail} · ${formatDate(line.at)}`,
            kind: "credit" as const,
          })),
          ...purchaseRowsOf(history.data).map((line) => ({ ...line, kind: "purchase" as const })),
        ].toSorted((left, right) => right.at - left.at)
      : null,
    linesUnread: history.isError ? () => void history.refetch() : null,
    gifts,
    copying,
  };
};

const walletNameOf = (address: string, own: string | undefined): string =>
  own && isSameStarknetAddress(address, own) ? words.wallet.realmsWallet : words.wallet.starknetWallet;

const backupRowOf = (standing: WalletStanding | undefined): BackupRow | null => {
  if (!standing || standing.takenOver) return null;
  if (standing.backup !== null) return { wallet: standing.backup };
  return standing.backupPage !== null && opensThirdPartySignIn() ? { wallet: null } : null;
};
