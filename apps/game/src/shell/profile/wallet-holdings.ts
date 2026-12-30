import { MAINNET_TOKENS, type MainnetToken } from "@realms-world/chain";

import { tokenBalanceTextOf } from "../value/ledger";
import { useTokenBalances, WALLET_TOKENS } from "../value/token-balance";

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

export const decimalsOf = ({ key }: Holding) => MAINNET_TOKENS[key].decimals;
export const symbolOf = ({ key }: Pick<Holding, "key">) => MAINNET_TOKENS[key].symbol;
export const heldText = (holding: Holding) => tokenBalanceTextOf(holding.balance, decimalsOf(holding));
