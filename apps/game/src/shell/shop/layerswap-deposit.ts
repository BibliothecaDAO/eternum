import type { LayerswapDeposit, LayerswapQuote } from "@realms-world/identity";

import { identityClient } from "@/hooks/context/identity-session";

import { EVM_NATIVE_TOKEN } from "@realms-world/chain";

import {
  ensureEvmChain,
  erc20TransferUnitsOf,
  evmAccountOf,
  sendFundedEvmTransaction,
  type Eip1193Provider,
} from "./evm-wallet";
import { sendSolanaTransaction, signableSolanaTransaction, type SolanaPayer } from "./solana-wallet";

type EvmTransfer = Extract<LayerswapDeposit, { type: "transfer" }>;

export const sendLayerswapEvmDeposit = async (provider: Eip1193Provider, quote: LayerswapQuote["quote"]) => {
  for (const action of quote.depositActions) {
    await ensureEvmChain(provider, Number(action.network.chain_id));
    if (action.type === "sign") await authorizeGaslessDeposit(provider, quote.id, action.typed_data);
    else await sendDepositTransfer(provider, action);
  }
};

const authorizeGaslessDeposit = async (provider: Eip1193Provider, quoteId: string, typedData: unknown) => {
  const signer = await evmAccountOf(provider);
  const signature = await provider.request({
    method: "eth_signTypedData_v4",
    params: [signer, JSON.stringify(typedData)],
  });
  if (typeof signature !== "string") throw new Error("Wallet did not return a signature");
  await identityClient.authorizeLayerswapDeposit(quoteId, signature);
};

const sendDepositTransfer = async (provider: Eip1193Provider, action: EvmTransfer) => {
  const from = await evmAccountOf(provider);
  const transaction = {
    from,
    to: action.to_address,
    value: `0x${BigInt(action.amount_in_base_units).toString(16)}`,
    ...(action.call_data ? { data: action.call_data } : {}),
  };
  await sendFundedEvmTransaction(provider, depositSpendOf(action), transaction);
};

const depositSpendOf = (action: EvmTransfer) => {
  const { contract, symbol, decimals } = action.token;
  const units = contract === null ? BigInt(action.amount_in_base_units) : erc20TransferUnitsOf(action.call_data);
  if (units === null) throw new Error(`Layerswap asked for a ${symbol} deposit that is no token transfer`);
  return { token: contract ?? EVM_NATIVE_TOKEN, symbol, decimals, units, feeSymbol: action.fee_token.symbol };
};

export const sendLayerswapSolanaDeposit = async (payer: SolanaPayer, quote: LayerswapQuote["quote"]) => {
  for (const action of quote.depositActions) {
    if (action.type !== "transfer" || !action.call_data)
      throw new Error(`Layerswap asked a Solana wallet for a ${action.type} with no transaction`);
    const serialized = Uint8Array.from(atob(action.call_data), (char) => char.charCodeAt(0));
    await sendSolanaTransaction(payer, "mainnet-beta", signableSolanaTransaction(serialized));
  }
};
