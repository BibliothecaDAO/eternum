import { WALLET_WORDS } from "@/ui/design-system/kit/words";
import { formatExact } from "@bibliothecadao/types";
import { MAINNET_TOKENS, type MainnetToken } from "@realms-world/chain";
import { useQueries } from "@tanstack/react-query";

import { AppRow } from "@/ui/design-system/kit/app-elements";
import { Icon } from "@/ui/design-system/icon";

import { PAY_TOKEN_ICONS } from "../shop/pay-tokens";
import { tokenTextOf } from "../value/ledger";
import { useWalletFunds } from "../value/use-lords-balance";
import { tokenBalanceQuery } from "../value/token-balance";
import { WalletUnread } from "../value/wallet-unread";

export interface Holding {
  key: MainnetToken;
  address: string;
  balance: bigint;
}

const OTHER_TOKENS = (Object.keys(MAINNET_TOKENS) as MainnetToken[]).filter((key) => key !== "lords");

export const useHoldings = (address: string) => {
  const funds = useWalletFunds(address);
  const others = useQueries({
    queries: OTHER_TOKENS.map((key) => tokenBalanceQuery(MAINNET_TOKENS[key].address, address)),
  });
  if (funds.isPending) return null;
  const read = OTHER_TOKENS.flatMap((key, index): Holding[] => {
    const balance = others[index]?.data;
    return balance === undefined ? [] : [{ key, address: MAINNET_TOKENS[key].address, balance }];
  });
  const lords: Holding[] = funds.data ? [{ key: "lords", address: funds.data.token, balance: funds.data.balance }] : [];
  return {
    holdings: [...lords, ...read],
    unread: funds.isError || others.some(({ isError }) => isError),
    retry: () => {
      if (funds.isError) void funds.refetch();
      for (const other of others) if (other.isError) void other.refetch();
    },
  };
};

type HoldingsReading = NonNullable<ReturnType<typeof useHoldings>>;

export const AddressHoldings = ({ address }: { address: string }) => {
  const reading = useHoldings(address);
  return reading && <WalletHoldings reading={reading} />;
};

export const WalletHoldings = ({ reading }: { reading: HoldingsReading }) => (
  <>
    <section className="flex flex-col gap-1">
      <span className="text-app-label text-app-muted">{WALLET_WORDS.holdings}</span>
      {reading.holdings.map((holding) => (
        <div key={holding.key} data-wallet-holding={holding.key}>
          <AppRow
            lead={<Icon name={PAY_TOKEN_ICONS[holding.key]} size={32} />}
            title={symbolOf(holding)}
            trail={<b className="text-app-strong text-app-ink">{heldText(holding)}</b>}
          />
        </div>
      ))}
    </section>
    {reading.unread && <WalletUnread onRetry={reading.retry} />}
  </>
);

export const decimalsOf = ({ key }: Holding) => MAINNET_TOKENS[key].decimals;
export const symbolOf = ({ key }: Holding) => MAINNET_TOKENS[key].symbol;
const heldText = (holding: Holding) => {
  const [whole, fraction] = tokenTextOf(holding.balance, decimalsOf(holding)).split(".");
  return fraction ? `${formatExact(BigInt(whole!))}.${fraction}` : formatExact(BigInt(whole!));
};
