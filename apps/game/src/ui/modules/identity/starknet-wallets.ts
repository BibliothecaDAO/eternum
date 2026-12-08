import { WALLET_WORDS } from "@/ui/design-system/kit/words";

export const STARKNET_WALLETS = [
  { id: "argentX", name: WALLET_WORDS.ready, note: WALLET_WORDS.extension, extension: true },
  { id: "argentWebWallet", name: WALLET_WORDS.ready, note: WALLET_WORDS.byEmail, extension: false },
  { id: "braavos", name: WALLET_WORDS.braavos, note: WALLET_WORDS.extension, extension: true },
  { id: "bramble", name: WALLET_WORDS.bramble, note: WALLET_WORDS.extension, extension: true },
  { id: "controller", name: WALLET_WORDS.controller, note: "", extension: false },
] as const;

type StarknetWallet = (typeof STARKNET_WALLETS)[number];

export type BrowserExtensionId = Extract<StarknetWallet, { extension: true }>["id"];

export const BROWSER_EXTENSIONS = STARKNET_WALLETS.flatMap((wallet) =>
  wallet.extension ? [wallet.id] : [],
) satisfies BrowserExtensionId[];

export const STARKNET_WALLET_NAMES = [...new Set(STARKNET_WALLETS.map(({ name }) => name))].join(" · ");
