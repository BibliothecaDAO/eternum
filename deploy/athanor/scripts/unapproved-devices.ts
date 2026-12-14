import { RpcProvider, type ProviderInterface } from "starknet";
import {
  operatorRequest,
  readDevicesOfEveryAccount,
  revokeAccountDevice,
  type AccountDevice,
} from "../../../packages/core/src/account/realms-account";

const DEVICES_PER_REQUEST = 500;

export type AskIdentity = (path: string, body: object) => Promise<unknown>;

export async function checkDevices(
  provider: ProviderInterface,
  ask: AskIdentity,
  { revoke, report }: { revoke: boolean; report: (event: object) => void },
): Promise<void> {
  const chainId = await provider.getChainId();
  const devices = await readDevicesOfEveryAccount(provider);
  const unapproved = await findUnapprovedDevices(chainId, devices, ask);
  for (const device of unapproved) {
    report({ event: "device_never_approved", ...device });
    if (revoke) {
      await removeDevice(provider, chainId, device, ask);
      report({ event: "device_removed", ...device });
    }
  }
  report({ event: "devices_checked", devices: devices.length, unapproved: unapproved.length });
}

async function findUnapprovedDevices(chainId: string, devices: readonly AccountDevice[], ask: AskIdentity) {
  const found: AccountDevice[] = [];
  for (let start = 0; start < devices.length; start += DEVICES_PER_REQUEST) {
    const part = devices.slice(start, start + DEVICES_PER_REQUEST);
    const { unapproved } = (await ask("unapproved", { chainId, devices: part })) as { unapproved: AccountDevice[] };
    found.push(...unapproved);
  }
  return found;
}

const removeDevice = (provider: ProviderInterface, chainId: string, device: AccountDevice, ask: AskIdentity) =>
  revokeAccountDevice({
    shard: { provider, chainId },
    ...device,
    revoke: ({ counter }) => ask("remove-unapproved", { chainId, ...device, counter }),
  });

const identityAt =
  (identityUrl: string, token: string): AskIdentity =>
  async (path, body) => {
    const response = await operatorRequest(new URL(`/api/operator/devices/${path}`, identityUrl).href, token, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`The identity service answered ${response.status}: ${await response.text()}`);
    return response.json();
  };

async function main(): Promise<void> {
  const [rpcUrl, identityUrl, mode] = process.argv.slice(2);
  const token = process.env.OPERATOR_TOKEN;
  if (!rpcUrl || !identityUrl || !token || (mode !== undefined && mode !== "--revoke"))
    throw new Error("Usage: OPERATOR_TOKEN=... bun unapproved-devices.ts RPC_URL IDENTITY_URL [--revoke]");
  await checkDevices(new RpcProvider({ nodeUrl: rpcUrl }), identityAt(identityUrl, token), {
    revoke: mode === "--revoke",
    report: (event) => console.log(JSON.stringify(event)),
  });
}

if (import.meta.main) await main();
