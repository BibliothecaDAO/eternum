import { WorkerEntrypoint } from "cloudflare:workers";

import type { DeviceChange } from "@realms-world/identity/account";

import { createGuardian, type Guardian, type WalletExecution } from "./guardian";

interface GuardianEnv {
  GUARDIAN_PRIVATE_KEY: string;
  WALLET_GUARDIAN_REPLACEMENT_PRIVATE_KEY?: string;
  DEVICE_GUARDIAN_PRIVATE_KEY: string;
}

export default class GuardianWorker extends WorkerEntrypoint<GuardianEnv> implements Guardian {
  override fetch(): Response {
    return new Response(null, { status: 404 });
  }

  publicKey() {
    return this.guardian().publicKey();
  }

  replacementKey() {
    return this.guardian().replacementKey();
  }

  devicePublicKey() {
    return this.guardian().devicePublicKey();
  }

  signDeviceChange(change: DeviceChange) {
    return this.guardian().signDeviceChange(change);
  }

  signWalletExecution(chainId: string, wallet: string, execution: WalletExecution, coSigner?: string, backup?: string) {
    return this.guardian().signWalletExecution(chainId, wallet, execution, coSigner, backup);
  }

  private guardian() {
    return createGuardian({
      wallet: this.privateKey("GUARDIAN_PRIVATE_KEY"),
      ...(this.env.WALLET_GUARDIAN_REPLACEMENT_PRIVATE_KEY && {
        walletReplacement: this.privateKey("WALLET_GUARDIAN_REPLACEMENT_PRIVATE_KEY"),
      }),
      device: this.privateKey("DEVICE_GUARDIAN_PRIVATE_KEY"),
    });
  }

  private privateKey(name: keyof GuardianEnv) {
    const key = this.env[name] ?? "";
    if (!/^0x[0-9a-fA-F]{1,64}$/.test(key)) throw new Error(`${name} is not set to a hex private key`);
    return key;
  }
}
