#!/usr/bin/env bun
import { accountIdentity, newKey } from "./chain";
import { deploymentEnvironment } from "./deploy";
import { PublicError, reportFailure } from "./errors";
import { WALLET_REPLACEMENT_KEY, workerById, type Platform, type Secrets } from "./platform";
import type { PrivateStore } from "./private-store";
import { runPrivateSteps } from "./private-steps";
import type { Step } from "./run";

const USAGE = "Usage: pnpm run wallet-co-signer <dev|production> /absolute/private-directory [--apply]";

export interface WalletCoSignerContext {
  store: PrivateStore;
  platform: Pick<Platform, "secretNames" | "secretsPresent" | "installSecrets">;
}

export function walletCoSignerSteps({ store, platform }: WalletCoSignerContext): Step[] {
  const worker = workerById("guardian");
  const savedKey = () => store.read<Secrets>("secrets.json")?.walletReplacement;
  const secret = () => ({ [WALLET_REPLACEMENT_KEY]: savedKey()! });
  return [
    {
      name: "Newer key that co-signs wallets",
      payer: "none",
      cost: "0 STRK",
      inspect: async () => {
        const key = savedKey();
        if (key) return { done: true, detail: `public key ${accountIdentity(key).publicKey}` };
        if ((await platform.secretNames(worker)).includes(WALLET_REPLACEMENT_KEY))
          throw new PublicError(
            "The guardian Worker already holds a newer co-signer; use the private directory it was made in",
          );
        return { done: false, detail: "a new key in the private secrets.json, never printed" };
      },
      apply: async () => {
        const secrets = store.read<Secrets>("secrets.json");
        if (!secrets) throw new PublicError("secrets.json is missing; run setup for this environment first");
        store.write("secrets.json", { ...secrets, walletReplacement: newKey() });
      },
    },
    {
      name: `Guardian Worker secret ${WALLET_REPLACEMENT_KEY}`,
      payer: "none",
      cost: "0 STRK",
      inspect: async () => ({
        done: savedKey() !== undefined && (await platform.secretsPresent(worker, secret())),
        detail: "installed from secrets.json beside the first key, which stays",
      }),
      apply: () => platform.installSecrets(worker, secret()),
    },
  ];
}

export function parseArguments(args: string[]) {
  const apply = args.at(-1) === "--apply";
  const [environment, directory, ...extra] = apply ? args.slice(0, -1) : args;
  if (!directory || extra.length) throw new PublicError(USAGE);
  return { environment: deploymentEnvironment(environment), directory, apply };
}

async function main() {
  const run = parseArguments(process.argv.slice(2));
  const finished = await runPrivateSteps(run, ({ store, platform }) => walletCoSignerSteps({ store, platform }));
  if (run.apply && finished)
    console.log("Back up the private directory now: wallets made from here on need this key to send.");
}

if (import.meta.main) main().catch(reportFailure);
