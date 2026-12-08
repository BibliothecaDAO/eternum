import type { IconMeaning } from "@/ui/design-system/icon-meaning";
import { WALLET_WORDS } from "@/ui/design-system/kit/words";

export const STARKNET_WALLETS = [
  { id: "argentX", name: WALLET_WORDS.ready, note: WALLET_WORDS.extension, icon: "brand-ready", extension: true },
  {
    id: "argentWebWallet",
    name: WALLET_WORDS.ready,
    note: WALLET_WORDS.byEmail,
    icon: "brand-ready",
    extension: false,
  },
  { id: "braavos", name: WALLET_WORDS.braavos, note: WALLET_WORDS.extension, icon: "brand-braavos", extension: true },
  { id: "bramble", name: WALLET_WORDS.bramble, note: WALLET_WORDS.extension, icon: "brand-bramble", extension: true },
  { id: "controller", name: WALLET_WORDS.controller, note: "", icon: "backpack", extension: false },
] as const satisfies readonly { id: string; name: string; note: string; icon: IconMeaning; extension: boolean }[];

type StarknetWallet = (typeof STARKNET_WALLETS)[number];

export type BrowserExtensionId = Extract<StarknetWallet, { extension: true }>["id"];

export const BROWSER_EXTENSIONS = STARKNET_WALLETS.flatMap((wallet) =>
  wallet.extension ? [wallet.id] : [],
) satisfies BrowserExtensionId[];

export const STARKNET_WALLET_NAMES = [...new Set(STARKNET_WALLETS.map(({ name }) => name))].join(" · ");
