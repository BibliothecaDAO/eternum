import { formatShort } from "@bibliothecadao/types";
import type { WalletStanding } from "@realms-world/identity";

import { useIdentitySession } from "@/hooks/context/identity-session";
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
import { lordsShortTextOf } from "@/shell/value/ledger";
import { type SeasonRewardState, useCurrentSeasonReward } from "@/shell/value/season-reward-context";
import { useLordsBalance } from "@/shell/value/use-lords-balance";
import { usePayer } from "@/shell/value/use-payer";

import { useReportedFailure } from "../windows/service-failure";

export type WalletLine = (AccountHistoryRow & { kind: "credit" }) | (PurchaseRow & { kind: "purchase" });

export interface BackupRow {
  wallet: string | null;
}

export interface HallWalletView {
  lords: string | null;
  fragments: string | null;
  hasWallet: boolean;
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
    lords: lords === null ? null : lordsShortTextOf(lords),
    fragments: fragments === null ? null : formatShort(fragments),
    hasWallet: Boolean(payer),
    backup: backupRowOf(standing),
    unread: failed ? retry : null,
    reward,
    lines: history.data
      ? [
          ...creditRowsOf(history.data, games).map((line) => ({ ...line, kind: "credit" as const })),
          ...purchaseRowsOf(history.data).map((line) => ({ ...line, kind: "purchase" as const })),
        ].toSorted((left, right) => right.at - left.at)
      : null,
    linesUnread: history.isError ? () => void history.refetch() : null,
    gifts,
    copying,
  };
};

const backupRowOf = (standing: WalletStanding | undefined): BackupRow | null => {
  if (!standing || standing.takenOver) return null;
  if (standing.backup !== null) return { wallet: standing.backup };
  return standing.backupPage !== null && opensThirdPartySignIn() ? { wallet: null } : null;
};
