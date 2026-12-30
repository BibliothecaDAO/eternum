import type { DefaultWallet, NewPasskey, WalletCallRequest, WalletStanding } from "@realms-world/identity";
import { passkeyPublicKeyX, WALLET_GAS_TOKEN, WALLET_RECOVERY } from "@realms-world/identity/wallet";
import { constants, outsideExecution, OutsideExecutionVersion } from "starknet";

import type { identityClient } from "@/hooks/context/identity-session";
import { l2Provider } from "@/runtime/l2-rpc";

import { LAB_REALMS_WALLET, LAB_WALLET_STANDINGS } from "./app-lab-fixtures";

const FORWARDER = "0x127021a1b5a52d3174c2ab077c2b043c80369250d29428cee956d76ee51584f";
const FEE = { estimated: 4n * 10n ** 17n, max: 9n * 10n ** 17n };
const WEEK_SECONDS = 7 * 86_400;
const SENT = "0x1ab";

let made: DefaultWallet | null = null;
let recoveryReadyAt: number | null = null;

type LabStanding = keyof typeof LAB_WALLET_STANDINGS;

let standing: WalletStanding | null = null;

const openingStanding = (): WalletStanding => {
  const named = new URLSearchParams(window.location.search).get("standing") ?? "";
  return named in LAB_WALLET_STANDINGS ? LAB_WALLET_STANDINGS[named as LabStanding] : LAB_WALLET_STANDINGS.open;
};

const settleChange = ({ entrypoint, calldata }: WalletCallRequest) => {
  if (entrypoint === WALLET_RECOVERY.cancel) recoveryReadyAt = null;
  if (entrypoint === "change_guardians") standing = LAB_WALLET_STANDINGS.open;
  if (entrypoint !== "change_owners") return;
  const added = BigInt(calldata[0]!) === 0n ? BigInt(calldata[3]!) : null;
  standing = {
    ...LAB_WALLET_STANDINGS.open,
    backup: added === null ? null : `0x${added.toString(16).padStart(40, "0")}`,
  };
};

let asked: readonly WalletCallRequest[] = [];

const bytesOf = (text: string) =>
  Uint8Array.from(atob(text.replaceAll("-", "+").replaceAll("_", "/")), (character) => character.charCodeAt(0));

const labWalletOf = (passkey?: Pick<NewPasskey, "credentialId" | "publicKey">): DefaultWallet => ({
  ...LAB_REALMS_WALLET,
  ...(passkey && { credentialId: passkey.credentialId, publicKeyX: passkeyPublicKeyX(bytesOf(passkey.publicKey)) }),
  origin: window.location.origin,
  rpId: window.location.hostname,
});

const nowSeconds = () => Math.floor(Date.now() / 1000);

const isFree = (calls: readonly WalletCallRequest[]) => calls[0]?.contractAddress === LAB_REALMS_WALLET.address;

const FEE_CALL: WalletCallRequest = {
  contractAddress: WALLET_GAS_TOKEN,
  entrypoint: "transfer",
  calldata: [FORWARDER, `0x${FEE.max.toString(16)}`, "0x0"],
};

const executionOf = (calls: readonly WalletCallRequest[]) =>
  outsideExecution.getTypedData(
    constants.StarknetChainId.SN_MAIN,
    { caller: FORWARDER, execute_after: 1, execute_before: nowSeconds() + 3_600 },
    "0x77",
    isFree(calls) ? [...calls] : [...calls, FEE_CALL],
    OutsideExecutionVersion.V2,
  );

export const labWalletAnswers = (
  hasWallet: boolean,
  spend: (code: unknown) => Promise<void>,
): Partial<typeof identityClient> => ({
  readDefaultWallet: async () => made ?? (hasWallet ? labWalletOf() : null),
  readWalletStanding: async () => (standing ??= openingStanding()),
  createDefaultWallet: async ({ passkey, code }) => {
    if (code !== undefined) await spend(code);
    return (made = labWalletOf(passkey));
  },
  buildDefaultWalletCall: async (calls) => {
    asked = calls;
    return {
      typedData: executionOf(calls) as unknown as Record<string, unknown>,
      fee: isFree(calls) ? null : { estimated: String(FEE.estimated), max: String(FEE.max) },
    };
  },
  executeDefaultWalletCall: async () => {
    settleChange(asked[0]!);
    return SENT;
  },
  startWalletRecovery: async ({ code }) => {
    await spend(code);
    recoveryReadyAt = nowSeconds() + WEEK_SECONDS;
    return SENT;
  },
});

const escapeAnswer = (): string[] =>
  recoveryReadyAt === null
    ? ["0x0", "0x0", "0x1", "0x0"]
    : [`0x${recoveryReadyAt.toString(16)}`, "0x2", "0x0", "0x1", "0x4", "0x1"];

export const LAB_CONTROLLER_CLASS = "0x0743c83c41ce99ad470aa308823f417b2141e02e04571f5c0004e743556e7faf";

export const answerWalletReads = (waiting: boolean, classHash = "0x456") => {
  if (waiting) recoveryReadyAt ??= nowSeconds() + WEEK_SECONDS;
  const provider = l2Provider();
  const { callContract, waitForTransaction, getClassHashAt } = provider;
  const call = callContract.bind(provider);
  Object.assign(provider, {
    callContract: async (...[request, block]: Parameters<typeof call>) =>
      request.entrypoint === "get_escape_and_status" ? escapeAnswer() : call(request, block),
    getClassHashAt: async (address: string) => (address === LAB_REALMS_WALLET.address ? "0x456" : classHash),
    waitForTransaction: async () => ({ isReverted: () => false }),
  });
  return () => {
    recoveryReadyAt = null;
    Object.assign(provider, { callContract, waitForTransaction, getClassHashAt });
  };
};
