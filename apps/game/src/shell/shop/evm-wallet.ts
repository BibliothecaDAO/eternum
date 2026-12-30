import { message } from "@bibliothecadao/types";
import { EVM_NATIVE_TOKEN, type AllowedEvmPaymentChainId } from "@realms-world/chain";

const ERC20_TRANSFER_SELECTOR = "0xa9059cbb";
const ERC20_BALANCE_OF_SELECTOR = "0x70a08231";
const ETH_DECIMALS = 18;
const EVM_ADDRESS_PATTERN = /^0x[0-9a-fA-F]{40}$/;
const EVM_QUOTE_MEMO_PATTERN = /^[0-9a-fA-F]{32}$/;
const MAX_UINT256 = (1n << 256n) - 1n;

export const evmHexChainId = (chainId: number): string => `0x${chainId.toString(16)}`;

export interface Eip1193Provider {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
}

export class EvmChainRefusedError extends Error {
  readonly chainId: string;
  constructor(chainId: string, expectedChainId: string) {
    super(`Ethereum chain (${expectedChainId}) required, got ${chainId || "unknown"}`);
    this.name = "EvmChainRefusedError";
    this.chainId = chainId;
  }
}

interface EvmShortfall {
  readonly short: "payment" | "fee";
  readonly symbol: string;
  readonly decimals: number;
  readonly needed: bigint;
  readonly held: bigint;
}

export class EvmFundsShortError extends Error {
  readonly shortfall: EvmShortfall;
  constructor(shortfall: EvmShortfall) {
    super(
      message("notice.insufficientToken", {
        symbol: shortfall.symbol,
        short: shortfall.short,
        needed: shortfall.needed,
        held: shortfall.held,
      }),
    );
    this.name = "EvmFundsShortError";
    this.shortfall = shortfall;
  }
}

const normalizeEvmChainId = (value: unknown): string => {
  if (typeof value === "number" && Number.isSafeInteger(value) && value >= 0) {
    return `0x${value.toString(16)}`;
  }
  if (typeof value === "string") {
    const trimmed = value.trim().toLowerCase();
    if (/^0x[0-9a-f]+$/.test(trimmed)) return `0x${BigInt(trimmed).toString(16)}`;
    if (/^\d+$/.test(trimmed)) return `0x${BigInt(trimmed).toString(16)}`;
  }
  return "";
};

const ERC20_TRANSFER_DATA = new RegExp(`^${ERC20_TRANSFER_SELECTOR}[0-9a-fA-F]{64}([0-9a-fA-F]{64})`);

export const erc20TransferUnitsOf = (data: string | null): bigint | null => {
  const amount = data ? ERC20_TRANSFER_DATA.exec(data)?.[1] : undefined;
  return amount ? BigInt(`0x${amount}`) : null;
};

export const encodeErc20Transfer = (recipient: string, amount: bigint, quoteMemo: string): string => {
  if (!EVM_ADDRESS_PATTERN.test(recipient)) throw new Error(`Invalid EVM recipient: ${recipient}`);
  if (amount <= 0n || amount > MAX_UINT256) throw new Error(`Invalid ERC-20 transfer amount: ${amount}`);
  if (!EVM_QUOTE_MEMO_PATTERN.test(quoteMemo)) throw new Error(`Invalid EVM quote memo: ${quoteMemo}`);
  const paddedRecipient = recipient.slice(2).toLowerCase().padStart(64, "0");
  const paddedAmount = amount.toString(16).padStart(64, "0");
  return `${ERC20_TRANSFER_SELECTOR}${paddedRecipient}${paddedAmount}${quoteMemo.toLowerCase()}`;
};

export const ensureEvmChain = async (provider: Eip1193Provider, targetChainId: number): Promise<void> => {
  const expectedHex = evmHexChainId(targetChainId);
  const initial = normalizeEvmChainId(await provider.request({ method: "eth_chainId" }));
  if (initial === expectedHex) return;
  try {
    await provider.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: expectedHex }],
    });
  } catch {
    throw new EvmChainRefusedError(initial, expectedHex);
  }
  const switched = normalizeEvmChainId(await provider.request({ method: "eth_chainId" }));
  if (switched !== expectedHex) throw new EvmChainRefusedError(switched, expectedHex);
};

interface EvmPayment {
  readonly chainId: AllowedEvmPaymentChainId;
  readonly token: string;
  readonly symbol: string;
  readonly decimals: number;
  readonly treasury: string;
  readonly units: string;
  readonly memo: string | null;
}

const evmPaymentTransaction = (from: string, payment: EvmPayment) => {
  const units = BigInt(payment.units);
  if (isNativeEth(payment.token)) {
    if (!EVM_ADDRESS_PATTERN.test(payment.treasury)) throw new Error(`Invalid EVM recipient: ${payment.treasury}`);
    if (units <= 0n || units > MAX_UINT256) throw new Error(`Invalid ETH amount: ${units}`);
    return { from, to: payment.treasury, value: `0x${units.toString(16)}` };
  }
  if (!EVM_ADDRESS_PATTERN.test(payment.token)) throw new Error(`Invalid token contract address: ${payment.token}`);
  if (payment.memo === null) throw new Error("A token transfer needs its quote memo");
  return { from, to: payment.token, data: encodeErc20Transfer(payment.treasury, units, payment.memo), value: "0x0" };
};

const isNativeEth = (token: string) => token.toLowerCase() === EVM_NATIVE_TOKEN.toLowerCase();

const quantityOf = (answer: unknown, what: string): bigint => {
  if (typeof answer !== "string" || !/^0x[0-9a-fA-F]*$/.test(answer)) throw new Error(`${what} returned no quantity`);
  return answer === "0x" ? 0n : BigInt(answer);
};

const readHexQuantity = async (provider: Eip1193Provider, method: string, params: unknown[]): Promise<bigint> =>
  quantityOf(await provider.request({ method, params }), method);

const maxFeePerGasOf = async (provider: Eip1193Provider): Promise<bigint> => {
  const block = (await provider.request({ method: "eth_getBlockByNumber", params: ["latest", false] })) as {
    baseFeePerGas?: unknown;
  } | null;
  const baseFee = quantityOf(block?.baseFeePerGas, "eth_getBlockByNumber baseFeePerGas");
  const gasPrice = await readHexQuantity(provider, "eth_gasPrice", []);
  return baseFee + gasPrice;
};

const tokenBalanceOf = (provider: Eip1193Provider, token: string, account: string) =>
  readHexQuantity(provider, "eth_call", [
    { to: token, data: `${ERC20_BALANCE_OF_SELECTOR}${account.slice(2).toLowerCase().padStart(64, "0")}` },
    "latest",
  ]);

interface EvmSpend {
  readonly token: string;
  readonly symbol: string;
  readonly decimals: number;
  readonly units: bigint;
  readonly feeSymbol: string;
}

interface EvmTransaction {
  readonly from: string;
  readonly to: string;
  readonly value: string;
  readonly data?: string;
}

const FUNDS_CHECK_MS = 5_000;

const shortfallOf = async (
  provider: Eip1193Provider,
  spend: EvmSpend,
  transaction: EvmTransaction,
): Promise<EvmShortfall | null> => {
  const units = spend.units;
  const native = isNativeEth(spend.token);
  const ethHeld = await readHexQuantity(provider, "eth_getBalance", [transaction.from, "latest"]);
  const paymentHeld = native ? ethHeld : await tokenBalanceOf(provider, spend.token, transaction.from);
  if (paymentHeld < units)
    return { short: "payment", symbol: spend.symbol, decimals: spend.decimals, needed: units, held: paymentHeld };
  const gas = await readHexQuantity(provider, "eth_estimateGas", [transaction]);
  const fee = gas * (await maxFeePerGasOf(provider));
  const ethLeftForFee = ethHeld - (native ? units : 0n);
  if (ethLeftForFee < fee)
    return { short: "fee", symbol: spend.feeSymbol, decimals: ETH_DECIMALS, needed: fee, held: ethLeftForFee };
  return null;
};

const shortfallOrUnknown = (
  provider: Eip1193Provider,
  spend: EvmSpend,
  transaction: EvmTransaction,
): Promise<EvmShortfall | null> => {
  const unread = new Promise<null>((resolve) => setTimeout(() => resolve(null), FUNDS_CHECK_MS));
  const read = shortfallOf(provider, spend, transaction).catch((error: unknown) => {
    console.warn("evm_funds_unread", error);
    return null;
  });
  return Promise.race([read, unread]);
};

export const evmAccountOf = async (provider: Eip1193Provider): Promise<string> => {
  const accounts = (await provider.request({ method: "eth_requestAccounts" })) as unknown;
  const from = Array.isArray(accounts) && typeof accounts[0] === "string" ? accounts[0] : null;
  if (!from || !EVM_ADDRESS_PATTERN.test(from)) throw new Error("No EVM account returned by wallet");
  return from;
};

const evmTransactionHashOf = (hash: unknown): string => {
  if (typeof hash !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(hash)) {
    throw new Error("Wallet did not return a valid Ethereum transaction hash");
  }
  return hash;
};

export const sendFundedEvmTransaction = async (
  provider: Eip1193Provider,
  spend: EvmSpend,
  transaction: EvmTransaction,
): Promise<string> => {
  const shortfall = await shortfallOrUnknown(provider, spend, transaction);
  if (shortfall) throw new EvmFundsShortError(shortfall);
  return evmTransactionHashOf(await provider.request({ method: "eth_sendTransaction", params: [transaction] }));
};

export const sendEvmPayment = async (provider: Eip1193Provider, payment: EvmPayment): Promise<string> => {
  const from = await evmAccountOf(provider);
  await ensureEvmChain(provider, payment.chainId);
  const spend = {
    token: payment.token,
    symbol: payment.symbol,
    decimals: payment.decimals,
    units: BigInt(payment.units),
    feeSymbol: "ETH",
  };
  return sendFundedEvmTransaction(provider, spend, evmPaymentTransaction(from, payment));
};
