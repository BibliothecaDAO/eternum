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

export const useHoldings = (address: string | null) => {
  const balances = useTokenBalances(WALLET_TOKENS, address);
  return {
    holdings: WALLET_TOKENS.flatMap(({ key, address }, index): Holding[] => {
      const balance = balances[index]?.data;
      return balance === undefined ? [] : [{ key, address, balance }];
    }),
    pending: WALLET_TOKENS.flatMap(({ key }, index) => (balances[index]?.isPending ? [key] : [])),
    unread: balances.some(({ isError }) => isError),
    retry: () => {
      for (const balance of balances) if (balance.isError) void balance.refetch();
    },
  };
};

interface TokenRowProps {
  token: Pick<Holding, "key">;
  held: string;
  "data-wallet-holding"?: MainnetToken;
  "data-wallet-reading"?: MainnetToken;
}

type HoldingsReading = ReturnType<typeof useHoldings>;

export const AddressHoldings = ({ address }: { address: string }) => <WalletHoldings reading={useHoldings(address)} />;

export const WalletHoldings = ({ reading }: { reading: HoldingsReading }) => (
  <>
    <section className="flex flex-col gap-1">
      <span className="text-app-label text-app-muted">{words.wallet.holdings}</span>
      {WALLET_TOKENS.map(({ key }) => {
        const holding = reading.holdings.find((held) => held.key === key);
        if (holding) return <HoldingRow key={key} holding={holding} />;
        return (
          reading.pending.includes(key) && <TokenRow key={key} token={{ key }} held="…" data-wallet-reading={key} />
        );
      })}
    </section>
    {reading.unread && <WalletUnread onRetry={reading.retry} />}
  </>
);

export const HoldingRow = ({ holding }: { holding: Holding }) => (
  <TokenRow token={holding} held={heldText(holding)} data-wallet-holding={holding.key} />
);

const TokenRow = ({ token, held, ...marks }: TokenRowProps) => (
  <div {...marks}>
    <AppRow
      lead={<Icon name={PAY_TOKEN_ICONS[token.key]} size={32} />}
      title={symbolOf(token)}
      trail={<b className="text-app-strong text-app-ink">{held}</b>}
    />
  </div>
);

export const decimalsOf = ({ key }: Holding) => MAINNET_TOKENS[key].decimals;
export const symbolOf = ({ key }: Pick<Holding, "key">) => MAINNET_TOKENS[key].symbol;
export const heldText = (holding: Holding) => tokenBalanceTextOf(holding.balance, decimalsOf(holding));
