import type { ReactNode } from "react";
import type { AccountHistory } from "@realms-world/identity";

import { Icon } from "@/ui/design-system/icon";
import { AppChip, AppEmpty, AppPanel, AppRow, AppSkeleton } from "@/ui/design-system/kit/app-elements";
import { ServiceFailure } from "@/ui/design-system/kit/service-failure";
import { words } from "@/ui/design-system/kit/words";

import { useDirectory } from "../herald";
import { useGiftedSealCodes } from "../play/gifted-seal-codes";
import { APP_GIFT_SURFACE } from "../shop/app-gift-surface";
import { GiftedSealCodesList } from "../shop/gifted-seal-codes-list";
import { useAccountHistory } from "./account-history";
import { type AccountHistoryRow, creditRowsOf, type PurchaseRow, purchaseRowsOf } from "./account-history-rows";

export const BoughtPanel = ({ owner }: { owner: string }) => {
  const history = useAccountHistory(owner);
  return (
    <AppPanel title={words.purchases.bought} icon="fragment">
      <HistoryList
        history={history}
        empty={words.purchases.nothingBought}
        rows={(read) => purchaseRowsOf(read).map(purchaseItem)}
      />
    </AppPanel>
  );
};

export const CreditedPanel = ({ owner }: { owner: string }) => {
  const history = useAccountHistory(owner);
  const games = useDirectory().data?.games ?? [];
  return (
    <AppPanel title={words.purchases.credited} icon="reward">
      <HistoryList
        history={history}
        empty={words.purchases.nothingCredited}
        rows={(read) => creditRowsOf(read, games).map(creditItem)}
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

const purchaseItem = ({ key, icon, title, detail, price, refunded }: PurchaseRow) => (
  <li key={key} data-purchase={key}>
    <AppRow
      lead={<Icon name={icon} size={28} />}
      title={title}
      detail={detail}
      trail={refunded ? <AppChip tone="gold">{words.purchases.refunded}</AppChip> : price}
    />
  </li>
);

const creditItem = ({ key, icon, title, detail }: AccountHistoryRow) => (
  <li key={key} data-credit={key}>
    <AppRow lead={<Icon name={icon} size={28} />} title={title} detail={detail} />
  </li>
);
