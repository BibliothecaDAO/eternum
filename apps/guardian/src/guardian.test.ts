import { ec, hash, outsideExecution, typedData } from "starknet";
import { describe, expect, it } from "vitest";
import { deviceChangeHash } from "@realms-world/identity/account";
import { backupAddCall, backupRemoveCall, coSignerReplacement, type AskedCall } from "@realms-world/identity/wallet";

import {
  createGuardian,
  UnknownCoSignerError,
  walletExecutionMessage,
  WalletSelfCallError,
  type WalletExecution,
} from "./guardian";

const KEY = "0x2dccce1da22003777062ee0870e9881b460a8b7eca276870f57c601f182136c";
const DEVICE_KEY = "0xde71ce";
const KEYS = { wallet: KEY, device: DEVICE_KEY };
const CHAIN = "0x534e5f4d41494e";
const WALLET = "0x35efade21eb19a6c67fb463480ceaafc2a79423993c3f8cb0fad6a05cd517e9";
const LORDS = "0x124aeb495b947201f5fac96fd1138e326ad86195b98df6dec9009158a533b49";

const execution = (to: string): WalletExecution => ({
  caller: "0x414e595f43414c4c4552",
  nonce: "0x7",
  executeAfter: "0x1",
  executeBefore: "0x6a000000",
  calls: [{ to, selector: hash.getSelectorFromName("transfer"), calldata: ["0x1", "0x5", "0x0"] }],
});

it("approves devices with a key that co-signs no wallet", async () => {
  const guardian = createGuardian(KEYS);
  const change = { chainId: CHAIN, account: WALLET, action: "ADD" as const, deviceKey: "0x1", counter: 1 };
  const { r, s } = await guardian.signDeviceChange(change);
  const signedBy = (key: string) =>
    ec.starkCurve.verify(
      new ec.starkCurve.Signature(BigInt(r), BigInt(s)),
      deviceChangeHash(change),
      ec.starkCurve.getPublicKey(key),
    );
  expect([signedBy(DEVICE_KEY), signedBy(KEY)]).toEqual([true, false]);
  expect([await guardian.devicePublicKey(), await guardian.publicKey()]).toEqual([
    ec.starkCurve.getStarkKey(DEVICE_KEY),
    ec.starkCurve.getStarkKey(KEY),
  ]);
});

describe("guardian co-signature on a default wallet", () => {
  it("signs the outside execution's SNIP-12 hash for that wallet with the guardian key", async () => {
    const guardian = createGuardian(KEYS);
    const signature = await guardian.signWalletExecution(CHAIN, WALLET, execution(LORDS));
    const digest = typedData.getMessageHash(walletExecutionMessage(CHAIN, execution(LORDS)), WALLET);
    const point = ec.starkCurve.getPublicKey(KEY);
    expect(
      ec.starkCurve.verify(new ec.starkCurve.Signature(BigInt(signature.r), BigInt(signature.s)), digest, point),
    ).toBe(true);
  });

  it("hashes as starknet.js's own execute_from_outside_v2 message", () => {
    const reference = outsideExecution.getTypedData(
      CHAIN,
      { caller: "0x414e595f43414c4c4552", execute_after: 1, execute_before: 0x6a000000 },
      "0x7",
      [{ contractAddress: LORDS, entrypoint: "transfer", calldata: ["0x1", "0x5", "0x0"] }],
      "2",
    );
    expect(typedData.getMessageHash(walletExecutionMessage(CHAIN, execution(LORDS)), WALLET)).toBe(
      typedData.getMessageHash(reference, WALLET),
    );
  });

  const selfCall = (entrypoint: string, extra: WalletExecution["calls"] = []): WalletExecution => ({
    ...execution(LORDS),
    calls: [{ to: WALLET, selector: hash.getSelectorFromName(entrypoint), calldata: [] }, ...extra],
  });

  it("refuses every other call to the wallet itself: owner, guardian and upgrade changes", async () => {
    for (const entrypoint of ["transfer", "change_owners", "change_guardians", "trigger_escape_guardian", "upgrade"])
      await expect(createGuardian(KEYS).signWalletExecution(CHAIN, WALLET, selfCall(entrypoint))).rejects.toThrow(
        WalletSelfCallError,
      );
  });

  const NEWER_KEY = "0x5ec0d";
  const publicOf = (key: string) => ec.starkCurve.getStarkKey(key);
  const replacing = createGuardian({ ...KEYS, walletReplacement: NEWER_KEY });
  const built = ({ contractAddress, entrypoint, calldata }: AskedCall) => ({
    to: contractAddress,
    selector: hash.getSelectorFromName(entrypoint),
    calldata: [...calldata],
  });
  const replacementCall = (from: string, to: string) => built(coSignerReplacement(WALLET, from, to));
  const only = (...calls: WalletExecution["calls"]): WalletExecution => ({ ...execution(LORDS), calls });

  it("co-signs its own replacement alone, and no other change of guardian", async () => {
    const exact = replacementCall(publicOf(KEY), publicOf(NEWER_KEY));
    await expect(replacing.signWalletExecution(CHAIN, WALLET, only(exact))).resolves.toHaveProperty("r");
    for (const refused of [
      only(exact, ...execution(LORDS).calls),
      only(replacementCall(publicOf(KEY), "0x5eed")),
      only(replacementCall(publicOf(NEWER_KEY), publicOf(KEY))),
      only({ ...exact, calldata: ["0x0", ...exact.calldata.slice(2)] }),
    ])
      await expect(replacing.signWalletExecution(CHAIN, WALLET, refused)).rejects.toThrow(WalletSelfCallError);
    await expect(createGuardian(KEYS).signWalletExecution(CHAIN, WALLET, only(exact))).rejects.toThrow(
      WalletSelfCallError,
    );
  });

  it("co-signs the named backup wallet's add and remove alone, and no other change of owner", async () => {
    const BACKUP = "0x71c7656ec7ab88b098defb751b7401b5f6d8976f";
    const guardian = createGuardian(KEYS);
    const add = built(backupAddCall(WALLET, BACKUP));
    const remove = built(backupRemoveCall(WALLET, BACKUP));
    const signs = (execution: WalletExecution, backup?: string) =>
      guardian.signWalletExecution(CHAIN, WALLET, execution, undefined, backup);
    for (const change of [add, remove]) {
      await expect(signs(only(change), BACKUP)).resolves.toHaveProperty("r");
      await expect(signs(only(change))).rejects.toThrow(WalletSelfCallError);
      await expect(signs(only(change), "0x5eed")).rejects.toThrow(WalletSelfCallError);
      await expect(signs(only(change, ...execution(LORDS).calls), BACKUP)).rejects.toThrow(WalletSelfCallError);
    }
    const passkeyGuid = "0xabc";
    for (const calldata of [
      ["0x0", "0x1", "0x1", BACKUP, "0x1"],
      ["0x0", "0x2", "0x3", BACKUP, "0x3", "0x5eed", "0x1"],
      ["0x1", passkeyGuid, "0x0", "0x1"],
      ["0x1", passkeyGuid, "0x1", "0x3", BACKUP, "0x1"],
    ])
      await expect(signs(only({ ...add, calldata }), BACKUP)).rejects.toThrow(WalletSelfCallError);
  });

  it("signs with the key the wallet has, and refuses a key it does not hold", async () => {
    const digest = typedData.getMessageHash(walletExecutionMessage(CHAIN, execution(LORDS)), WALLET);
    for (const key of [KEY, NEWER_KEY]) {
      const { r, s } = await replacing.signWalletExecution(CHAIN, WALLET, execution(LORDS), publicOf(key));
      const signature = new ec.starkCurve.Signature(BigInt(r), BigInt(s));
      expect(ec.starkCurve.verify(signature, digest, ec.starkCurve.getPublicKey(key))).toBe(true);
    }
    await expect(replacing.signWalletExecution(CHAIN, WALLET, execution(LORDS), "0x5eed")).rejects.toThrow(
      UnknownCoSignerError,
    );
    expect([await replacing.publicKey(), await replacing.replacementKey()]).toEqual([
      publicOf(KEY),
      publicOf(NEWER_KEY),
    ]);
    expect(await createGuardian(KEYS).replacementKey()).toBeNull();
  });

  it("takes part in a recovery step only when it is the execution's one call", async () => {
    const guardian = createGuardian(KEYS);
    for (const entrypoint of ["trigger_escape_owner", "escape_owner", "cancel_escape"]) {
      await expect(guardian.signWalletExecution(CHAIN, WALLET, selfCall(entrypoint))).resolves.toHaveProperty("r");
      await expect(
        guardian.signWalletExecution(CHAIN, WALLET, selfCall(entrypoint, execution(LORDS).calls)),
      ).rejects.toThrow(WalletSelfCallError);
    }
  });
});
