#!/usr/bin/env bun
import { Account, RpcProvider, logger } from "starknet";
import { accountIdentity, balance, deployAccount, isAccountDeployed, newKey, type Keys } from "./chain";
import { deploymentEnvironment } from "./deploy";
import { PublicError, reportFailure } from "./errors";
import { writeAddressBook } from "./ledger";
import { Platform, shopReceiverSecrets, workerById } from "./platform";
import { PrivateStore } from "./private-store";
import { runSteps, type Step } from "./run";
import { addressBook, environments, root, STRK, WEI, type Inputs, type Target } from "./settings";

const USAGE = "Usage: pnpm run shop-receiver <dev|production> /absolute/private-directory [--apply]";
const DEPLOYABLE_BALANCE = 1n * WEI;
const SN_MAIN = 0x534e5f4d41494en;

type AddressBook = Record<string, string>;

export interface ShopReceiverContext {
  target: Target;
  store: PrivateStore;
  provider: RpcProvider;
  platform: Pick<Platform, "secretsPresent" | "installSecrets">;
  book: { read: () => AddressBook; write: (book: AddressBook) => void };
  output: (line: string) => void;
}

const waiting = (detail: string) => ({ done: false, waiting: detail, detail });

export function shopReceiverSteps(context: ShopReceiverContext): Step[] {
  const keys = () => context.store.read<Keys>("keys.json");
  const key = () => keys()?.shopReceiver;
  const address = () => accountIdentity(key()!).address;
  const identity = workerById("identity");
  return [
    {
      name: "Shop receiving key",
      payer: "none",
      cost: "0 STRK",
      inspect: async () => {
        if (!keys()) return waiting("keys.json is missing; run setup for this environment first");
        return { done: !!key(), detail: "one key in the private keys.json, never printed" };
      },
      apply: async () => context.store.write("keys.json", { ...keys()!, shopReceiver: newKey() }),
    },
    {
      name: "Shop receiving account",
      payer: "the shop receiving account",
      cost: "its own deployment fee, from the STRK it is funded with",
      inspect: async () => {
        if (!key()) return waiting("The shop receiving key is not made yet");
        if (BigInt(await context.provider.getChainId()) !== SN_MAIN) throw new PublicError("Starknet mainnet required");
        if (await isAccountDeployed(context.provider, key()!))
          return { done: true, detail: `deployed at ${address()}` };
        if ((await balance(context.provider, STRK, address())) < DEPLOYABLE_BALANCE)
          return waiting(`Fund this address with about 5 STRK, then run the same command again: ${address()}`);
        return { done: false, detail: `deploy the account at ${address()}` };
      },
      apply: () =>
        deployAccount(
          context.provider,
          new Account({ provider: context.provider, address: address(), signer: key()! }),
          key()!,
          context.output,
        ),
    },
    {
      name: "Shop receiver in the address book",
      payer: "none",
      cost: "0 STRK",
      inspect: async () => {
        if (!key()) return waiting("The shop receiving key is not made yet");
        const named = context.book.read().shopReceiver;
        if (named && BigInt(named) !== BigInt(address()))
          throw new PublicError("The address book names another shop receiver; restore its private directory");
        return { done: !!named, detail: `contracts/common/addresses/${context.target.book} names shopReceiver` };
      },
      apply: async () => {
        context.book.write({ ...context.book.read(), shopReceiver: address() });
        context.output(`Commit contracts/common/addresses/${context.target.book}: it names shopReceiver ${address()}.`);
      },
    },
    {
      name: "Identity Worker secret SHOP_RECEIVER_KEY",
      payer: "none",
      cost: "0 STRK",
      inspect: async () => {
        if (!key()) return waiting("The shop receiving key is not made yet");
        return {
          done: await context.platform.secretsPresent(identity, shopReceiverSecrets(keys()!)),
          detail: "installed from keys.json; the value never reaches a command line or the output",
        };
      },
      apply: () => context.platform.installSecrets(identity, shopReceiverSecrets(keys()!)),
    },
  ];
}

export async function main(args = process.argv.slice(2)) {
  logger.setLogLevel("OFF");
  const [environment, directory, flag, ...extra] = args;
  if (!directory || extra.length || (flag && flag !== "--apply")) throw new PublicError(USAGE);
  const target = environments[deploymentEnvironment(environment)];
  process.umask(0o077);
  const apply = flag === "--apply";
  const store = new PrivateStore(directory, root, apply);
  if (store.read<{ environment: string }>("deployment.json")?.environment !== environment)
    throw new PublicError("The private directory belongs to another environment, or setup has not run");
  const inputs = store.read<Inputs>("inputs.json");
  if (!inputs?.rpc || !inputs.cloudflareToken) throw new PublicError("Run setup for this environment first");
  const context: ShopReceiverContext = {
    target,
    store,
    provider: new RpcProvider({ nodeUrl: inputs.rpc, blockIdentifier: "latest" }),
    platform: new Platform(target, inputs, store, apply),
    book: { read: () => addressBook(target), write: (book) => writeAddressBook(target, book) },
    output: console.log,
  };
  context.output(apply ? "Applying the shop receiving account's missing steps." : "DRY RUN: nothing is made or sent.");
  const unlock = apply ? store.lock() : () => {};
  try {
    await runSteps(shopReceiverSteps(context), apply, context.output);
  } finally {
    unlock();
  }
}

if (import.meta.main) main().catch(reportFailure);
