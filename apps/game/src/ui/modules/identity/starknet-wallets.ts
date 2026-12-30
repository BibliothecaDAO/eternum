import type { IconMeaning } from "../../design-system/icon-meaning";
import { words } from "../../design-system/kit/words";

const BRAMBLE = {
  id: "bramble",
  name: words.wallet.bramble,
  note: words.wallet.extension,
  icon: "brand-bramble",
  site: "https://bramble.fi",
} as const;

export const STARKNET_WALLETS = [
  { id: "argentX", name: words.wallet.ready, note: words.wallet.extension, icon: "brand-ready" },
  { id: "braavos", name: words.wallet.braavos, note: words.wallet.extension, icon: "brand-braavos" },
  BRAMBLE,
] as const satisfies readonly {
  id: string;
  name: string;
  note: string;
  icon: IconMeaning;
  site?: string;
}[];

export const WALLET_TO_GET = BRAMBLE;

export type StarknetWalletId = (typeof STARKNET_WALLETS)[number]["id"];

export const STARKNET_WALLET_NAME_LIST = [...new Set(STARKNET_WALLETS.map(({ name }) => name))];
