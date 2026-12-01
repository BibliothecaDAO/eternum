import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { CODE_PURCHASES, type AccountCredit, type AccountHistory, type AccountPurchase } from "@realms-world/identity";
import { formatDollars } from "@bibliothecadao/types";
import { SHOP_PACK_IDS, type ShopPackId } from "@bibliothecadao/eternum/game-client";

import { identityClient } from "@/hooks/context/identity-session";
import { type IconMeaning, Icon } from "@/ui/design-system/icon";
import { AppChip, AppEmpty, AppPanel, AppRow, AppSkeleton } from "@/ui/design-system/kit/app-elements";
import { ServiceFailure } from "@/ui/design-system/kit/service-failure";
import { FRAGMENTS_PAGE_WORDS, PURCHASES_WORDS, SHOP_WORDS } from "@/ui/design-system/kit/words";

import { type DirectoryGame, useDirectory } from "../herald";
import { useGiftedSealCodes } from "../play/gifted-seal-codes";
import { gameTitle } from "../season-tab/history-row";
import { APP_GIFT_SURFACE } from "../shop/app-gift-surface";
import { purchaseSummary } from "../shop/fragment-payment";
import type { DirectPurchaseTarget } from "../shop/fragments-route";
import { GiftedSealCodesList } from "../shop/gifted-seal-codes-list";

const accountHistoryKey = (owner: string) => ["accountHistory", owner] as const;

const useAccountHistory = (owner: string) =>
  useQuery({ queryKey: accountHistoryKey(owner), queryFn: () => identityClient.accountHistory() });

export const BoughtPanel = ({ owner }: { owner: string }) => {
  const history = useAccountHistory(owner);
  return (
    <AppPanel title={PURCHASES_WORDS.bought} icon="fragment">
      <HistoryList
        history={history}
        empty={PURCHASES_WORDS.nothingBought}
        rows={(read) => read.purchases.flatMap(purchaseRow)}
      />
    </AppPanel>
  );
};

export const CreditedPanel = ({ owner }: { owner: string }) => {
  const history = useAccountHistory(owner);
  const games = useDirectory().data?.games ?? [];
  return (
    <AppPanel title={PURCHASES_WORDS.credited} icon="reward">
      <HistoryList
        history={history}
        empty={PURCHASES_WORDS.nothingCredited}
        rows={(read) => [
          ...read.credits.flatMap((credit) => creditRow(credit, games)),
          ...read.redeemed.map(redeemedRow),
        ]}
      />
    </AppPanel>
  );
};

export const GiftCodesPanel = ({ owner }: { owner: string }) => {
  const gifts = useGiftedSealCodes(owner).data?.gifts ?? [];
  if (gifts.length === 0) return null;
  return (
    <AppPanel>
      <GiftedSealCodesList gifts={gifts} surface={APP_GIFT_SURFACE} />
    </AppPanel>
  );
};

const HistoryList = ({
  history,
  empty,
  rows,
}: {
  history: { data?: AccountHistory; isPending: boolean; isError: boolean; error: unknown; refetch: () => unknown };
  empty: string;
  rows: (read: AccountHistory) => ReactNode[];
}) => {
  if (history.isError)
    return <ServiceFailure service="purchases" error={history.error} retry={() => void history.refetch()} />;
  if (history.isPending || !history.data) return <AppSkeleton />;
  const shown = rows(history.data);
  return shown.length > 0 ? <ul className="flex flex-col">{shown}</ul> : <AppEmpty icon="backpack" line={empty} />;
};

const isShopPackId = (packId: string): packId is ShopPackId => (SHOP_PACK_IDS as readonly string[]).includes(packId);

const targetOf = ({ target }: AccountPurchase): DirectPurchaseTarget | null | undefined => {
  if (target.kind === "fragments") return undefined;
  const gift = target.gift ? { gift: true as const } : {};
  if (target.kind === "seal") return { kind: "seal", ...gift };
  return isShopPackId(target.packId) ? { kind: "pack", packId: target.packId, ...gift } : null;
};

const purchaseRow = (purchase: AccountPurchase) => {
  const target = targetOf(purchase);
  if (target === null) return [];
  const summary = purchaseSummary(purchase.target.kind === "fragments" ? purchase.target.fragments : 0, target);
  return (
    <li key={purchase.id} data-purchase={purchase.id}>
      <AppRow
        lead={<Icon name={summary.icon} size={28} />}
        title={target?.gift ? SHOP_WORDS.giftOf(summary.label) : summary.label}
        detail={`${PURCHASES_WORDS.day(purchase.paidAt)} · ${FRAGMENTS_PAGE_WORDS.rails[purchase.rail]}`}
        trail={
          purchase.refunded ? <AppChip tone="gold">{PURCHASES_WORDS.refunded}</AppChip> : formatDollars(purchase.cents)
        }
      />
    </li>
  );
};

const gameNameOf = (games: readonly DirectoryGame[], credit: AccountCredit) => {
  const game = games.find((entry) => entry.chainId === credit.chainId && entry.game_id === credit.gameId);
  return game ? gameTitle(game) : PURCHASES_WORDS.game(credit.gameId);
};

const creditTarget = (credit: AccountCredit): DirectPurchaseTarget | null => {
  if (credit.kind === "seal") return { kind: "seal" };
  if (credit.kind === "pack")
    return credit.packId && isShopPackId(credit.packId) ? { kind: "pack", packId: credit.packId } : null;
  return credit.codeKind ? CODE_PURCHASES[credit.codeKind] : null;
};

const creditFace = (credit: AccountCredit): { icon: IconMeaning; name: string } | null => {
  if (credit.kind === "fragments") return { icon: "fragment", name: FRAGMENTS_PAGE_WORDS.pack(credit.amount ?? 0) };
  const target = creditTarget(credit);
  if (!target) return null;
  const summary = purchaseSummary(0, target);
  return { icon: summary.icon, name: credit.kind === "code" ? SHOP_WORDS.giftCodeOf(summary.label) : summary.label };
};

const creditRow = (credit: AccountCredit, games: readonly DirectoryGame[]) => {
  const face = creditFace(credit);
  if (!face) return [];
  return (
    <li key={credit.id} data-credit={credit.id}>
      <AppRow
        lead={<Icon name={face.icon} size={28} />}
        title={face.name}
        detail={`${credit.label} · ${gameNameOf(games, credit)} · ${PURCHASES_WORDS.day(credit.createdAt)}`}
      />
    </li>
  );
};

const redeemedRow = (redeemed: AccountHistory["redeemed"][number]) => {
  const summary = purchaseSummary(0, CODE_PURCHASES[redeemed.kind]);
  return (
    <li key={`redeemed:${redeemed.kind}`} data-redeemed={redeemed.kind}>
      <AppRow
        lead={<Icon name={summary.icon} size={28} />}
        title={summary.label}
        detail={`${PURCHASES_WORDS.codeRedeemed} · ${PURCHASES_WORDS.day(redeemed.redeemedAt)}`}
      />
    </li>
  );
};
