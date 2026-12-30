#!/usr/bin/env bun
import { isPermanentChain } from "../../packages/identity/src/account";
import { accountIdentity, newKey } from "./chain";
import { deploymentEnvironment } from "./deploy";
import { PublicError, reportFailure } from "./errors";
import { workerById, type Platform, type Secrets } from "./platform";
import type { PrivateStore } from "./private-store";
import { runPrivateSteps } from "./private-steps";
import type { Step } from "./run";
import type { Target } from "./settings";

const USAGE =
  "Usage: pnpm run device-guardian <dev|production> /absolute/private-directory [PUBLIC_KEY_TO_REPLACE] [--apply]";

export interface DeviceGuardianContext {
  store: PrivateStore;
  platform: Pick<Platform, "secretsPresent" | "installSecrets">;
  listedChain: () => Promise<string | null>;
  replaced?: string | undefined;
}

export function deviceGuardianSteps({ store, platform, listedChain, replaced }: DeviceGuardianContext): Step[] {
  const worker = workerById("guardian");
  const secret = () => ({ DEVICE_GUARDIAN_PRIVATE_KEY: savedKey(store)! });
  return [
    {
      name: "Key that approves devices",
      payer: "none",
      cost: "0 STRK",
      inspect: async () => {
        if (!needsNewKey(store, replaced)) return { done: true, detail: `public key ${publicKeyOf(savedKey(store)!)}` };
        await refuseChainBuiltOnTheKey(listedChain);
        return { done: false, detail: "a new key in the private secrets.json, never printed" };
      },
      apply: async () => makeKey(store, replaced),
    },
    {
      name: "Guardian Worker secret DEVICE_GUARDIAN_PRIVATE_KEY",
      payer: "none",
      cost: "0 STRK",
      inspect: async () => ({
        done: savedKey(store) !== undefined && (await platform.secretsPresent(worker, secret())),
        detail: "installed from secrets.json; the wallets' GUARDIAN_PRIVATE_KEY is never sent",
      }),
      apply: () => platform.installSecrets(worker, secret()),
    },
  ];
}

const savedKey = (store: PrivateStore) => store.read<Secrets>("secrets.json")?.deviceGuardian;
const publicKeyOf = (key: string) => accountIdentity(key).publicKey;
const replacedRecord = (publicKey: string) => `device-guardian-${BigInt(publicKey).toString(16)}.json`;

function needsNewKey(store: PrivateStore, replaced: string | undefined): boolean {
  const key = savedKey(store);
  if (!key) return true;
  if (!replaced) return false;
  if (BigInt(publicKeyOf(key)) === BigInt(replaced)) return true;
  if (store.read(replacedRecord(replaced))) return false;
  throw new PublicError(`secrets.json holds the key ${publicKeyOf(key)}, not the one to replace`);
}

async function refuseChainBuiltOnTheKey(listedChain: DeviceGuardianContext["listedChain"]) {
  const chainId = await listedChain();
  if (chainId && !isPermanentChain(chainId))
    throw new PublicError(
      `The directory lists chain ${chainId}, whose player addresses are made from this key: a new one would lose them. Remove that chain from the directory first`,
    );
}

function makeKey(store: PrivateStore, replaced: string | undefined): void {
  const secrets = store.read<Secrets>("secrets.json");
  if (!secrets) throw new PublicError("secrets.json is missing; run setup for this environment first");
  if (replaced) store.write(replacedRecord(replaced), { deviceGuardian: secrets.deviceGuardian });
  store.write("secrets.json", { ...secrets, deviceGuardian: newKey() });
}

export async function readListedChain({ origin }: Target): Promise<string | null> {
  const response = await fetch(`${origin}/api/directory`, {
    redirect: "error",
    headers: { "User-Agent": "realms-deployment/1" },
    signal: AbortSignal.timeout(10_000),
  });
  const listing = response.ok ? ((await response.json()) as { shard?: { chainId: string } | null }) : undefined;
  if (listing?.shard === undefined)
    throw new PublicError("The directory does not say which chain is open to players", response.status);
  return listing.shard && listing.shard.chainId;
}

export function parseArguments(args: string[]) {
  const apply = args.at(-1) === "--apply";
  const [environment, directory, replaced, ...extra] = apply ? args.slice(0, -1) : args;
  if (!directory || extra.length || (replaced !== undefined && !/^0x[0-9a-fA-F]{1,64}$/.test(replaced)))
    throw new PublicError(USAGE);
  return { environment: deploymentEnvironment(environment), directory, replaced, apply };
}

async function main() {
  const { replaced, ...run } = parseArguments(process.argv.slice(2));
  const finished = await runPrivateSteps(run, ({ target, store, platform }) =>
    deviceGuardianSteps({ store, platform, listedChain: () => readListedChain(target), replaced }),
  );
  if (run.apply && finished && replaced)
    console.log(
      `A chain that already runs lets no new device sign in until it names the new key. On its box: python3 deploy/athanor/scripts/operator-command.py replace-key ${run.environment} guardian ${replaced}`,
    );
}

if (import.meta.main) main().catch(reportFailure);
