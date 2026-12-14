import { expect, test } from "bun:test";
import { LAUNCHER_LABEL, RELAY_LABEL } from "../../../packages/value-ledger/src/shard-accounts";
import { serviceAccountAddress } from "../../../config/deployer/clean/world/native/service-accounts";
import { inspectGameRoles } from "./inspect-shard-roles";
import type { RpcProvider } from "starknet";
import type { NativeWorldManifest } from "../../../config/deployer/clean/world/native/types";

function fixture(views: Record<string, string[]> = {}) {
  const values: Record<string, string[]> = {
    authentication: ["0x9", "0x9", "0x7"],
    owner: ["0x11"],
    launcher: [serviceAccountAddress(LAUNCHER_LABEL, "0x9", "0x33")],
    ledger_operator: [serviceAccountAddress(RELAY_LABEL, "0x9", "0x33")],
    vrf_public_key: ["0xb", "0xc"],
    l2_gas_bound: ["0x47868c00"],
    ...views,
  };
  return {
    host: { deployer: { address: "0x11", publicKey: "0x1", classHash: "0x8" } },
    manifest: {
      world: { address: "0x33" },
      shard: {
        accountClassHash: "0x9",
        guardianPublicKey: "0x7",
        vrfPublicKey: { x: "0xb", y: "0xc" },
        l2GasBound: "0x47868c00",
      },
    } as NativeWorldManifest,
    provider: {
      getClassHashAt: async () => "0x8",
      getStorageAt: async () => "0x1",
      callContract: async ({ entrypoint }: { entrypoint: string }) => values[entrypoint],
    } as unknown as RpcProvider,
  };
}

test("the deployer owns Games and each service holds its own account's role", async () => {
  expect(await inspectGameRoles(fixture())).toEqual([
    { role: "deployer", address: "0x11" },
    { role: "Games owner", address: "0x11" },
    { role: "Games launcher", address: serviceAccountAddress(LAUNCHER_LABEL, "0x9", "0x33") },
    { role: "Games ledger operator", address: serviceAccountAddress(RELAY_LABEL, "0x9", "0x33") },
  ]);
  for (const role of ["owner", "launcher", "ledger_operator"])
    await expect(inspectGameRoles(fixture({ [role]: ["0x99"] }))).rejects.toThrow("pinned identity");
});

test("an approved account class and a replaced guardian key are accepted, a guardian that is the owner's key is not", async () => {
  expect(await inspectGameRoles(fixture({ authentication: ["0x9", "0xa", "0x66"] }))).toHaveLength(4);
  await expect(inspectGameRoles(fixture({ authentication: ["0x9", "0x9", "0x1"] }))).rejects.toThrow("guardian key");
});

test("another origin class, randomness key, play bound or an unset role is refused", async () => {
  const invalid: Record<string, string[]>[] = [
    { authentication: ["0xa", "0x9", "0x7"] },
    { vrf_public_key: ["0xb", "0xd"] },
    { l2_gas_bound: ["0x1"] },
    { ledger_operator: ["0x0"] },
  ];
  for (const views of invalid) await expect(inspectGameRoles(fixture(views))).rejects.toThrow();
});
