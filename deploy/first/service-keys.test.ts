import { expect, test } from "bun:test";
import { ec } from "starknet";
import { requireServiceKeys } from "./service-keys";
import { environments } from "./settings";

const keys = { launcher: "0x126", shardRelay: "0x127" };
const inputs = { public_rpc_url: "https://rpc.test", public_herald_url: "https://herald.test" };
const recorded = {
  ...inputs,
  launcher_public_key: ec.starkCurve.getStarkKey("0x126"),
  relay_public_key: ec.starkCurve.getStarkKey("0x127"),
};

function refusalOf(record: Parameters<typeof requireServiceKeys>[2]): string {
  try {
    requireServiceKeys(environments.dev, keys, record);
    return "accepted";
  } catch (error) {
    return (error as Error).message;
  }
}

test("only the services' own public keys are accepted; a missing or swapped one is refused with the two lines to write", () => {
  const { launcher_public_key, relay_public_key } = recorded;
  const swapped = { ...inputs, launcher_public_key: relay_public_key, relay_public_key: launcher_public_key };
  const refused = `deploy/release/dev.json must name the services' own public keys: ${JSON.stringify({ launcher_public_key, relay_public_key })}`;
  expect([recorded, inputs, swapped].map(refusalOf)).toEqual(["accepted", refused, refused]);
});
