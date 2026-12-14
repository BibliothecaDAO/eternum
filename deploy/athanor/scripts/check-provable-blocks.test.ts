import { expect, test } from "bun:test";
import { invoke } from "../vrf/fixtures";
import { unprovableParts } from "./check-provable-blocks";

const hashed = (patch = {}) => ({ ...invoke(), transaction_hash: "0x1", ...patch });
const { account_deployment_data: _, ...deploy } = hashed();
const block = (patch = {}) => ({
  block_number: 7,
  starknet_version: "0.14.2",
  transactions: [hashed(), { ...deploy, type: "DEPLOY_ACCOUNT", transaction_hash: "0x2" }],
  ...patch,
});

test("a block of free transactions on the proven protocol can be proven", () => {
  expect(unprovableParts(block())).toEqual([]);
  expect(unprovableParts(block({ transactions: [] }))).toEqual([]);
});

test("each field the Starknet OS refuses names its transaction", () => {
  const { resource_bounds } = invoke();
  const priced = (["l1_gas", "l2_gas", "l1_data_gas"] as const).map((kind) => ({
    resource_bounds: { ...resource_bounds, [kind]: { ...resource_bounds[kind], max_price_per_unit: "0x1" } },
  }));
  for (const patch of [
    ...priced,
    { resource_bounds: undefined },
    { version: "0x1" },
    { tip: "0x1" },
    { paymaster_data: ["0x1"] },
    { account_deployment_data: ["0x1"] },
    { proof_facts: ["0x1"] },
    { nonce_data_availability_mode: "L2" },
    { fee_data_availability_mode: "L2" },
  ])
    expect(
      unprovableParts(block({ transactions: [hashed(), hashed({ ...patch, transaction_hash: "0xbad" })] })),
    ).toEqual(["block 7: transaction 0xbad"]);
});

test("another protocol version needs another Starknet OS", () => {
  expect(unprovableParts(block({ starknet_version: "0.14.3" }))).toEqual(["block 7: protocol 0.14.3"]);
});
