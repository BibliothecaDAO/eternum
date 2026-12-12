import { words } from "@/ui/design-system/kit/words";
import { MAINNET_TOKENS, type MainnetToken } from "@realms-world/chain";

import { AppRow } from "@/ui/design-system/kit/app-elements";
import { Icon } from "@/ui/design-system/icon";

import { PAY_TOKEN_ICONS } from "../shop/pay-tokens";
import { tokenBalanceTextOf } from "../value/ledger";
import { useTokenBalances, WALLET_TOKENS } from "../value/token-balance";
import { WalletUnread } from "../value/wallet-unread";

export interface Holding {
  key: MainnetToken;
  address: string;
  balance: bigint;
}

export const useHoldings = (address: string) => {
  const balances = useTokenBalances(WALLET_TOKENS, address);
  if (balances.every(({ isPending }) => isPending)) return null;
  return {
    holdings: WALLET_TOKENS.flatMap(({ key, address }, index): Holding[] => {
      const balance = balances[index]?.data;
      return balance === undefined ? [] : [{ key, address, balance }];
    }),
    unread: balances.some(({ isError }) => isError),
    retry: () => {
      for (const balance of balances) if (balance.isError) void balance.refetch();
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
      <span className="text-app-label text-app-muted">{words.wallet.holdings}</span>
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
const heldText = (holding: Holding) => tokenBalanceTextOf(holding.balance, decimalsOf(holding));
