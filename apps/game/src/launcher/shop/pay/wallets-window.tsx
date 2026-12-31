import type { ShopPaymentMethods } from "@realms-world/identity";
import { useConnect } from "@starknet-react/core";

import { StarknetProvider } from "@/hooks/context/starknet-provider";
import { otherWalletChainsOf } from "@/shell/shop/fragment-payment";
import type { Paying } from "@/shell/shop/use-shop-checkout";
import { useWalletAction } from "@/shell/value/use-wallet-action";
import { windowKit } from "@/three/game-ui/window-kit";
import { icon } from "@/three/ui/ui-kit";
import { column, row, text, type UiBox } from "@/three/ui/ui-node";
import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import { type IconMeaning } from "@/ui/design-system/icon-meaning";
import { shortAddress } from "@/ui/design-system/kit/address";
import { words } from "@/ui/design-system/kit/words";
import { STARKNET_WALLETS } from "@/ui/modules/identity/starknet-wallets";

import { failureText } from "../../windows/failure-text";
import { walletUnread } from "../../windows/passkey-window";
import { shopWindow } from "../shop-window";
import { starknetPayerOf, type useShopWallets } from "./first-step";

const WALLET_ICON = 34;
const CHAIN_MARKS = {
  ethereum: {
    get name() {
      return words.fragmentsPage.rails.evm;
    },
    mark: "brand-eth",
  },
  solana: {
    get name() {
      return words.fragmentsPage.rails.solana;
    },
    mark: "brand-sol",
  },
} as const satisfies Record<string, { name: string; mark: IconMeaning }>;

interface WalletsWindowProps {
  methods: ShopPaymentMethods | undefined;
  payer: ReturnType<typeof useShopWallets>;
  pick: (paying: Paying) => void;
  onClose: () => void;
}

export const WalletsWindow = (props: WalletsWindowProps) => (
  <StarknetProvider>
    <Wallets {...props} />
  </StarknetProvider>
);

const Wallets = ({ methods, payer, pick, onClose }: WalletsWindowProps) => {
  const { connectors } = useConnect();
  const wallet = useWalletAction("link", async ({ address }, connectorId) => {
    const { name } = STARKNET_WALLETS.find(({ id }) => id === connectorId)!;
    pick({ rail: "starknet", from: { address, name, passkey: false } });
  });
  const chains = otherWalletChainsOf(methods);
  const takesStarknet = methods?.starknet !== false;
  const found = STARKNET_WALLETS.flatMap((choice) => {
    const connector = connectors.find(({ id }) => id === choice.id);
    return connector?.available() ? [{ choice, connector }] : [];
  });
  const isOpening = wallet.pending !== null && !wallet.signing;
  return shopWindow({
    title: words.fragmentsPage.payWithHeading,
    close: onClose,
    body: () => [
      methods?.stripe &&
        walletRow("stripe", words.fragmentsPage.methods.stripe, "brand-card", () => pick({ rail: "stripe" })),
      takesStarknet && payer.pending && windowKit().loadingRows(words.fragmentsPage.walletPending, 1),
      takesStarknet &&
        payer.controller &&
        text(words.wallet.controllerShop, windowKit().look.type.body, windowKit().look.tone.muted),
      takesStarknet && payer.failed && walletUnread(payer.retry),
      ...(takesStarknet ? payer.sources : []).map((source) =>
        walletRow(
          source.key,
          starknetPayerOf(source).name,
          "lock",
          () => pick({ rail: "starknet", from: starknetPayerOf(source) }),
          { detail: shortAddress(source.address) },
        ),
      ),
      ...(takesStarknet ? found : []).map(({ choice, connector }) =>
        walletRow(choice.id, choice.name, choice.icon, () => void wallet.open(connector), {
          end: wallet.pending === choice.id ? words.wallet.opening : undefined,
        }),
      ),
      ...(["ethereum", "solana"] as const)
        .filter((chain) => chains[chain])
        .map((chain) =>
          walletRow(chain, CHAIN_MARKS[chain].name, CHAIN_MARKS[chain].mark, () => pick({ rail: chain })),
        ),
      isOpening &&
        text(words.wallet.nothingOpened, windowKit().look.type.label, windowKit().look.tone.muted, { align: "center" }),
      failureText(wallet.error),
    ],
  });
};

const walletRow = (
  key: string,
  title: string,
  mark: IconMeaning,
  press: () => void,
  { detail, end }: { detail?: string; end?: string } = {},
): UiBox =>
  windowKit().panel({
    key,
    face: "bare",
    height: 56,
    justify: "center",
    pad: [4, 12, 4, 10],
    press,
    voice: "click",
    attributes: { "data-pay-wallet": key },
    body: [
      row(
        [
          icon(courtIcon(mark), WALLET_ICON),
          column(
            [
              text(title, windowKit().look.type.strong, windowKit().look.tone.ink, { lines: 1 }),
              detail !== undefined && text(detail, windowKit().look.type.label, windowKit().look.tone.muted),
            ],
            { grow: 1 },
          ),
          end !== undefined && text(end, windowKit().look.type.label, windowKit().look.tone.muted),
        ],
        { gap: 14, align: "center" },
      ),
    ],
  });
