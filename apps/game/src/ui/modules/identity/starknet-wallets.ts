import type { IconMeaning } from "../../design-system/icon-meaning";
import { words } from "../../design-system/kit/words";

const BRAMBLE = {
  id: "bramble",
  name: words.wallet.bramble,
  note: words.wallet.extension,
  icon: "brand-bramble",
  extension: true,
  site: "https://bramble.fi",
} as const;

export const STARKNET_WALLETS = [
  { id: "argentX", name: words.wallet.ready, note: words.wallet.extension, icon: "brand-ready", extension: true },
  { id: "braavos", name: words.wallet.braavos, note: words.wallet.extension, icon: "brand-braavos", extension: true },
  BRAMBLE,
  { id: "controller", name: words.wallet.controller, note: "", icon: "backpack", extension: false },
] as const satisfies readonly {
  id: string;
  name: string;
  note: string;
  icon: IconMeaning;
  extension: boolean;
  site?: string;
}[];

export const WALLET_TO_GET = BRAMBLE;

type StarknetWallet = (typeof STARKNET_WALLETS)[number];

export type StarknetWalletId = StarknetWallet["id"];

export type BrowserExtensionId = Extract<StarknetWallet, { extension: true }>["id"];

export const BROWSER_EXTENSIONS = STARKNET_WALLETS.flatMap((wallet) =>
  wallet.extension ? [wallet.id] : [],
) satisfies BrowserExtensionId[];

export const STARKNET_WALLET_NAME_LIST = [...new Set(STARKNET_WALLETS.map(({ name }) => name))];

export const STARKNET_WALLET_NAMES = STARKNET_WALLET_NAME_LIST.join(" · ");
