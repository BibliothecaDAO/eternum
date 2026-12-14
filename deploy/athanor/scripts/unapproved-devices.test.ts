import { expect, test } from "bun:test";
import { hash, num, type ProviderInterface } from "starknet";
import { checkDevices } from "./unapproved-devices";

const CHAIN = "0x5245414c4d535f444556";
const [added, revoked] = ["DeviceAdded", "DeviceRevoked"].map((name) => num.toHex(hash.starknetKeccak(name)));
const change = (kind: string | undefined, account: string, key: string) => ({
  from_address: account,
  keys: [kind, key],
});

const chainOf = (pages: object[][]) =>
  ({
    getChainId: async () => CHAIN,
    getEvents: async ({ continuation_token }: { continuation_token?: string }) => {
      const page = Number(continuation_token ?? 0);
      return { events: pages[page], ...(page + 1 < pages.length ? { continuation_token: String(page + 1) } : {}) };
    },
    callContract: async ({ contractAddress }: { contractAddress: string }) => [
      contractAddress === "0xa" ? "0x4" : "0x1",
    ],
  }) as unknown as ProviderInterface;

const chain = chainOf([
  [change(added, "0xa", "0x1"), change(added, "0xa", "0xbad"), change(added, "0xb", "0xbad")],
  [change(added, "0xa", "0x2"), change(revoked, "0xa", "0x2"), change(revoked, "0xb", "0xbad")],
]);

const identity = (approved: string[]) => {
  const asked: [string, object][] = [];
  const ask = async (path: string, body: object) => {
    asked.push([path, body]);
    const devices = (body as { devices?: { deviceKey: string }[] }).devices ?? [];
    return { unapproved: devices.filter(({ deviceKey }) => !approved.includes(deviceKey)) };
  };
  return { asked, ask };
};

const stolen = { account: "0xa", deviceKey: "0xbad" };
const held = { chainId: CHAIN, devices: [{ account: "0xa", deviceKey: "0x1" }, stolen] };

test("a dry run names the devices still on the chain that were never approved, and removes none", async () => {
  const { asked, ask } = identity(["0x1"]);
  const reported: object[] = [];
  await checkDevices(chain, ask, { revoke: false, report: (event) => reported.push(event) });
  expect(asked).toEqual([["unapproved", held]]);
  expect(reported).toEqual([
    { event: "device_never_approved", ...stolen },
    { event: "devices_checked", devices: 2, unapproved: 1 },
  ]);
});

test("a removal asks the service for that one device at the account's next counter", async () => {
  const { asked, ask } = identity(["0x1"]);
  const reported: object[] = [];
  await checkDevices(chain, ask, { revoke: true, report: (event) => reported.push(event) });
  expect(asked).toEqual([
    ["unapproved", held],
    ["remove-unapproved", { chainId: CHAIN, ...stolen, counter: 5 }],
  ]);
  expect(reported[1]).toEqual({ event: "device_removed", ...stolen });
});

test("more devices than one request holds are asked in parts, and every answer counts", async () => {
  const { asked, ask } = identity([]);
  const reported: object[] = [];
  const crowd = chainOf([Array.from({ length: 1001 }, (_, n) => change(added, "0xa", num.toHex(n + 1)))]);
  await checkDevices(crowd, ask, { revoke: false, report: (event) => reported.push(event) });
  expect(asked.map(([, body]) => (body as { devices: object[] }).devices.length)).toEqual([500, 500, 1]);
  expect(reported.at(-1)).toEqual({ event: "devices_checked", devices: 1001, unapproved: 1001 });
});
