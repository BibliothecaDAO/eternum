import type { IconMeaning } from "../../design-system/icon-meaning";
import { words } from "../../design-system/kit/words";

export const STARKNET_WALLETS = [
  { id: "argentX", name: words.wallet.ready, note: words.wallet.extension, icon: "brand-ready", extension: true },
  {
    id: "argentWebWallet",
    name: words.wallet.ready,
    note: words.wallet.byEmail,
    icon: "brand-ready",
    extension: false,
  },
  { id: "braavos", name: words.wallet.braavos, note: words.wallet.extension, icon: "brand-braavos", extension: true },
  { id: "bramble", name: words.wallet.bramble, note: words.wallet.extension, icon: "brand-bramble", extension: true },
  { id: "controller", name: words.wallet.controller, note: "", icon: "backpack", extension: false },
] as const satisfies readonly { id: string; name: string; note: string; icon: IconMeaning; extension: boolean }[];

type StarknetWallet = (typeof STARKNET_WALLETS)[number];

export type StarknetWalletId = StarknetWallet["id"];

export type BrowserExtensionId = Extract<StarknetWallet, { extension: true }>["id"];

export const BROWSER_EXTENSIONS = STARKNET_WALLETS.flatMap((wallet) =>
  wallet.extension ? [wallet.id] : [],
) satisfies BrowserExtensionId[];

export const STARKNET_WALLET_NAMES = [...new Set(STARKNET_WALLETS.map(({ name }) => name))].join(" · ");
