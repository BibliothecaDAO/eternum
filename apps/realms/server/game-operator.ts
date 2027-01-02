import { WorkerEntrypoint } from "cloudflare:workers";
import { deviceChangeHash, realmsAccountAddress, type DeviceChange } from "@realms-world/identity/account";
import { Account, ec, hash, num, RpcError, RpcProvider } from "starknet";
import { operatorRelease as release, type GameOperator } from "./game-enrollment";

interface Secrets {
  GAME_OPERATOR_RPC_URL: string;
  GAME_GUARDIAN_KEY: string;
  GAME_SUBMITTER_KEY: string;
  GAME_SUBMITTER_ADDRESS: string;
}

const player = (owner: string) => realmsAccountAddress(owner, release.accountClass, release.registryAddress);
const provider = (nodeUrl: string) => {
  if (new URL(nodeUrl).protocol !== "https:") throw new Error("game_rpc_invalid");
  return new RpcProvider({
    nodeUrl,
    blockIdentifier: "latest",
    baseFetch: async (url: RequestInfo | URL, init?: RequestInit) => {
      const response = await fetch(url, { ...init, redirect: "manual" });
      if (!response.ok) throw new Error("game_rpc_failed");
      return response;
    },
  });
};

export default class RegistryOperator extends WorkerEntrypoint<Secrets> implements GameOperator {
  override fetch() {
    return new Response(null, { status: 404 });
  }

  async #submitter() {
    const node = provider(this.env.GAME_OPERATOR_RPC_URL);
    const registry = (entrypoint: string, calldata: string[] = []) =>
      node.callContract({ contractAddress: release.registryAddress, entrypoint, calldata }, "latest");
    const [chain, auth, allowed] = await Promise.all([
      node.getChainId(),
      registry("authentication"),
      registry("is_allowed", [release.target]),
    ]);
    const expected = [release.accountClass, release.accountClass, release.guardian];
    if (
      BigInt(chain) !== BigInt(release.chainId) ||
      auth.length !== expected.length ||
      auth.some((value, i) => BigInt(value) !== BigInt(expected[i]!)) ||
      BigInt(allowed[0]!) !== 1n ||
      BigInt(ec.starkCurve.getStarkKey(this.env.GAME_GUARDIAN_KEY)) !== BigInt(release.guardian)
    )
      throw new Error("game_release_mismatch");
    return new Account({
      provider: node,
      address: this.env.GAME_SUBMITTER_ADDRESS,
      signer: this.env.GAME_SUBMITTER_KEY,
    });
  }

  async inspect(owner: string, device: string) {
    const node = await this.#submitter();
    const contractAddress = player(owner);
    try {
      if (BigInt(await node.getClassHashAt(contractAddress, "latest")) !== BigInt(release.accountClass))
        throw new Error("wrong_class");
    } catch (error) {
      if (error instanceof RpcError && error.baseError.code === 20) return null;
      throw error;
    }
    const read = async (entrypoint: string, calldata: string[] = []) =>
      BigInt((await node.callContract({ contractAddress, entrypoint, calldata }, "latest"))[0]!);
    if ((await read("realms_id")) !== BigInt(owner)) throw new Error("wrong_owner");
    const counter = Number(await read("device_change_counter"));
    if (!Number.isSafeInteger(counter + 1)) throw new Error("counter_invalid");
    const count = Number(
      BigInt(await node.getStorageAt(contractAddress, hash.getSelectorFromName("device_count"), "latest")),
    );
    return { counter, count, active: (await read("is_device", [device])) === 1n };
  }

  async deploy(owner: string) {
    const account = await this.#submitter();
    const result = await account.execute({
      contractAddress: "0x041a78e741e5af2fec34b695679bc6891742439f7afb8484ecd7766661ad02bf",
      entrypoint: "deployContract",
      calldata: [release.accountClass, owner, "0x0", "0x2", owner, release.registryAddress],
    });
    await account.waitForTransaction(result.transaction_hash);
  }

  async change(owner: string, change: DeviceChange) {
    const account = await this.#submitter();
    if (change.account !== player(owner) || change.chainId !== release.chainId) throw new Error("wrong_game_account");
    const { r, s } = ec.starkCurve.sign(deviceChangeHash(change), this.env.GAME_GUARDIAN_KEY);
    const result = await account.execute({
      contractAddress: change.account,
      entrypoint: change.action === "ADD" ? "add_device" : "revoke_device",
      calldata: [change.deviceKey, num.toHex(r), num.toHex(s)],
    });
    return result.transaction_hash;
  }

  async settled(hash: string) {
    const receipt = await provider(this.env.GAME_OPERATOR_RPC_URL).waitForTransaction(hash, {
      retries: 5,
      retryInterval: 1000,
      errorStates: [],
    });
    return (
      "finality_status" in receipt &&
      (receipt.finality_status === "ACCEPTED_ON_L2" || receipt.finality_status === "ACCEPTED_ON_L1")
    );
  }
}
