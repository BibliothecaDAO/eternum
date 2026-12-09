#!/usr/bin/env bun
import { RpcProvider, type Call } from "starknet";
import { avnuPaymaster, sponsoredKeyAccountSender } from "../../apps/realms/server/paymaster";
import { MAINNET_TOKENS } from "../../packages/chain/src/tokens";
import { accountIdentity, classAt, type Keys } from "./chain";
import { PublicError, reportFailure } from "./errors";
import { PrivateStore } from "./private-store";
import { addressBook, environments, root, type Inputs } from "./settings";

const USAGE = "Usage: pnpm run shop-receiver-sweep /absolute/dev-private-directory [--apply]";
const USDC = MAINNET_TOKENS.usdc;

export interface SweepChain {
  readUsdc: (address: string) => Promise<bigint>;
  send: (calls: Call[]) => Promise<string>;
}

export type SweepChainOf = (
  inputs: Pick<Inputs, "rpc" | "avnuPaymasterApiKey">,
  key: string,
  address: string,
) => SweepChain;

export async function main(
  args = process.argv.slice(2),
  output: (line: string) => void = console.log,
  chainOf: SweepChainOf = mainnetSweepChain,
  production: { shopReceiver?: string } = addressBook(environments.production),
) {
  const [directory, flag, ...extra] = args;
  if (!directory || extra.length || (flag && flag !== "--apply")) throw new PublicError(USAGE);
  const { inputs, key } = readDevReceiver(new PrivateStore(directory, root, false));
  const receiver = accountIdentity(key).address;
  const destination = production.shopReceiver;
  if (!destination)
    throw new PublicError(
      "contracts/common/addresses/production.json names no shopReceiver; run shop-receiver for production first",
    );
  const chain = chainOf(inputs, key, receiver);
  const usdc = await chain.readUsdc(receiver);
  if (usdc === 0n) return output(`The dev shop receiver ${receiver} holds no USDC: nothing to sweep.`);
  output(
    `The dev shop receiver ${receiver} holds ${usdcText(usdc)} USDC for the production shop receiver ${destination}, which converts it to LORDS.`,
  );
  if (flag !== "--apply") return output("Run again with --apply to send it, the fee sponsored by AVNU.");
  const hash = await chain.send([usdcTransfer(destination, usdc)]);
  output(`Sent ${usdcText(usdc)} USDC to the production shop receiver in ${hash}.`);
}

const readDevReceiver = (store: PrivateStore) => {
  if (store.read<{ environment: string }>("deployment.json")?.environment !== "dev")
    throw new PublicError("Give the dev private directory: the sweep moves the dev shop receiver's USDC");
  const key = store.read<Keys>("keys.json")?.shopReceiver;
  if (!key) throw new PublicError("The dev private directory holds no shop receiving key; run shop-receiver for dev");
  const inputs = store.read<Inputs>("inputs.json");
  if (!inputs?.rpc || !inputs.avnuPaymasterApiKey)
    throw new PublicError("inputs.json in the dev private directory needs rpc and avnuPaymasterApiKey");
  return { inputs, key };
};

const usdcTransfer = (recipient: string, amount: bigint): Call => ({
  contractAddress: USDC.address,
  entrypoint: "transfer",
  calldata: [recipient, amount.toString(), "0"],
});

const usdcText = (units: bigint) => {
  const scale = 10n ** BigInt(USDC.decimals);
  return `${units / scale}.${(units % scale).toString().padStart(USDC.decimals, "0")}`;
};

const mainnetSweepChain: SweepChainOf = (inputs, key, address) => {
  const provider = new RpcProvider({ nodeUrl: inputs.rpc, blockIdentifier: "latest" });
  const paymaster = avnuPaymaster(
    inputs.avnuPaymasterApiKey,
    async () => (await provider.getGasPrices("latest")).l2GasPrice,
  );
  const send = sponsoredKeyAccountSender(
    {
      paymaster,
      isDeployed: async (account) => (await classAt(provider, account)) !== undefined,
      succeeded: async (hash) => (await provider.waitForTransaction(hash, { retryInterval: 2_000 })).isSuccess(),
    },
    key,
    address,
  );
  return {
    readUsdc: async (account) => {
      const [low, high] = await provider.callContract({
        contractAddress: USDC.address,
        entrypoint: "balance_of",
        calldata: [account],
      });
      return BigInt(low!) + (BigInt(high!) << 128n);
    },
    send,
  };
};

if (import.meta.main) main().catch(reportFailure);
