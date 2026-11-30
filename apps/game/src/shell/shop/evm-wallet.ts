import { EVM_NATIVE_TOKEN, type AllowedEvmPaymentChainId } from "@realms-world/chain";

const ERC20_TRANSFER_SELECTOR = "0xa9059cbb";
const EVM_ADDRESS_PATTERN = /^0x[0-9a-fA-F]{40}$/;
const EVM_QUOTE_MEMO_PATTERN = /^[0-9a-fA-F]{32}$/;
const MAX_UINT256 = (1n << 256n) - 1n;

export const evmHexChainId = (chainId: AllowedEvmPaymentChainId): string => `0x${chainId.toString(16)}`;

export interface Eip1193Provider {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
}

export interface Eip6963ProviderInfo {
  readonly uuid: string;
  readonly name: string;
  readonly icon: string;
  readonly rdns: string;
}

export interface Eip6963ProviderDetail {
  readonly info: Eip6963ProviderInfo;
  readonly provider: Eip1193Provider;
}

export class EvmChainRefusedError extends Error {
  readonly chainId: string;
  constructor(chainId: string, expectedChainId: string) {
    super(`Ethereum chain (${expectedChainId}) required, got ${chainId || "unknown"}`);
    this.name = "EvmChainRefusedError";
    this.chainId = chainId;
  }
}

export class EvmContractWalletEthError extends Error {
  constructor() {
    super("A contract wallet cannot pay in ETH: its ETH reaches the treasury by an inner call");
    this.name = "EvmContractWalletEthError";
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

export const encodeErc20Transfer = (recipient: string, amount: bigint, quoteMemo: string): string => {
  if (!EVM_ADDRESS_PATTERN.test(recipient)) throw new Error(`Invalid EVM recipient: ${recipient}`);
  if (amount <= 0n || amount > MAX_UINT256) throw new Error(`Invalid ERC-20 transfer amount: ${amount}`);
  if (!EVM_QUOTE_MEMO_PATTERN.test(quoteMemo)) throw new Error(`Invalid EVM quote memo: ${quoteMemo}`);
  const paddedRecipient = recipient.slice(2).toLowerCase().padStart(64, "0");
  const paddedAmount = amount.toString(16).padStart(64, "0");
  return `${ERC20_TRANSFER_SELECTOR}${paddedRecipient}${paddedAmount}${quoteMemo.toLowerCase()}`;
};

export const discoverEip6963Providers = (target: Window = window, waitMs = 150): Promise<Eip6963ProviderDetail[]> =>
  new Promise((resolve) => {
    const byUuid = new Map<string, Eip6963ProviderDetail>();
    const onAnnounce = (event: Event) => {
      const detail = (event as CustomEvent<Eip6963ProviderDetail>).detail;
      if (!detail?.info?.uuid || !detail.provider) return;
      byUuid.set(detail.info.uuid, detail);
    };
    target.addEventListener("eip6963:announceProvider", onAnnounce);
    target.dispatchEvent(new Event("eip6963:requestProvider"));
    setTimeout(() => {
      target.removeEventListener("eip6963:announceProvider", onAnnounce);
      resolve([...byUuid.values()]);
    }, waitMs);
  });

export const ensureEvmChain = async (
  provider: Eip1193Provider,
  targetChainId: AllowedEvmPaymentChainId,
): Promise<void> => {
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
  readonly treasury: string;
  readonly units: string;
  readonly memo: string | null;
}

const evmPaymentTransaction = (from: string, payment: EvmPayment) => {
  const units = BigInt(payment.units);
  if (isNativeEthPayment(payment)) {
    if (!EVM_ADDRESS_PATTERN.test(payment.treasury)) throw new Error(`Invalid EVM recipient: ${payment.treasury}`);
    if (units <= 0n || units > MAX_UINT256) throw new Error(`Invalid ETH amount: ${units}`);
    return { from, to: payment.treasury, value: `0x${units.toString(16)}` };
  }
  if (!EVM_ADDRESS_PATTERN.test(payment.token)) throw new Error(`Invalid token contract address: ${payment.token}`);
  if (payment.memo === null) throw new Error("A token transfer needs its quote memo");
  return { from, to: payment.token, data: encodeErc20Transfer(payment.treasury, units, payment.memo), value: "0x0" };
};

const isNativeEthPayment = (payment: EvmPayment) => payment.token.toLowerCase() === EVM_NATIVE_TOKEN.toLowerCase();

const isContractAccount = async (provider: Eip1193Provider, account: string) => {
  const code = await provider.request({ method: "eth_getCode", params: [account, "latest"] });
  return typeof code === "string" && code !== "0x" && code !== "0x0";
};

export const sendEvmPayment = async (provider: Eip1193Provider, payment: EvmPayment): Promise<string> => {
  const accounts = (await provider.request({ method: "eth_requestAccounts" })) as unknown;
  const from = Array.isArray(accounts) && typeof accounts[0] === "string" ? accounts[0] : null;
  if (!from || !EVM_ADDRESS_PATTERN.test(from)) throw new Error("No EVM account returned by wallet");
  await ensureEvmChain(provider, payment.chainId);
  if (isNativeEthPayment(payment) && (await isContractAccount(provider, from))) throw new EvmContractWalletEthError();
  const hash = await provider.request({
    method: "eth_sendTransaction",
    params: [evmPaymentTransaction(from, payment)],
  });
  if (typeof hash !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(hash)) {
    throw new Error("Wallet did not return a valid Ethereum transaction hash");
  }
  return hash;
};
