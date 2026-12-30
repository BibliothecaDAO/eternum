import type { ShopPaymentMethods } from "@realms-world/identity";
import { useConnect } from "@starknet-react/core";

import { StarknetProvider } from "@/hooks/context/starknet-provider";
import { otherWalletChainsOf } from "@/shell/shop/fragment-payment";
import type { Paying } from "@/shell/shop/use-shop-checkout";
import type { usePayer } from "@/shell/value/use-payer";
import { useWalletAction } from "@/shell/value/use-wallet-action";
import { icon, loadingRows, panel, TONE, TYPE } from "@/three/ui/ui-kit";
import { column, row, text, type UiBox } from "@/three/ui/ui-node";
import { type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { shortAddress } from "@/ui/design-system/kit/address";
import { words } from "@/ui/design-system/kit/words";
import { STARKNET_WALLETS } from "@/ui/modules/identity/starknet-wallets";

import { controllerNotice } from "../../windows/controller-migration";
import { failureText } from "../../windows/failure-text";
import { walletUnread } from "../../windows/passkey-window";
import { smallWindow } from "../../windows/small-window";
import { useSmallWindow } from "../../windows/window-slot";
import { shopBanner } from "../shop-banner";
import { starknetPayerOf } from "./first-step";

const WALLET_ICON = 34;
const CHAIN_MARKS = {
  ethereum: { name: words.fragmentsPage.rails.evm, mark: "brand-eth" },
  solana: { name: words.fragmentsPage.rails.solana, mark: "brand-sol" },
} as const satisfies Record<string, { name: string; mark: IconMeaning }>;

interface WalletsWindowProps {
  controller?: boolean;
  methods: ShopPaymentMethods | undefined;
  payer: ReturnType<typeof usePayer>;
  pick: (paying: Paying) => void;
  onClose: () => void;
}

export const WalletsWindow = (props: WalletsWindowProps) => (
  <StarknetProvider>
    <Wallets {...props} />
  </StarknetProvider>
);

const Wallets = ({ methods, payer, pick, onClose, controller }: WalletsWindowProps) => {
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
  useSmallWindow(
    smallWindow({
      banner: shopBanner(),
      title: words.fragmentsPage.connectWalletHeading,
      close: onClose,
      body: () => [
        methods?.stripe &&
          walletRow("stripe", words.fragmentsPage.methods.stripe, "brand-card", () => pick({ rail: "stripe" })),
        takesStarknet &&
          payer.payer === undefined &&
          !payer.failed &&
          loadingRows(words.fragmentsPage.walletPending, 1),
        takesStarknet && controller && controllerNotice(),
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
        isOpening && text(words.wallet.nothingOpened, TYPE.label, TONE.muted, { align: "center" }),
        failureText(wallet.error),
      ],
    }),
  );
  return null;
};

const walletRow = (
  key: string,
  title: string,
  mark: IconMeaning,
  press: () => void,
  { detail, end }: { detail?: string; end?: string } = {},
): UiBox =>
  panel({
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
          icon(iconUrl(mark), WALLET_ICON),
          column(
            [
              text(title, TYPE.strong, TONE.ink, { lines: 1 }),
              detail !== undefined && text(detail, TYPE.label, TONE.muted),
            ],
            { grow: 1 },
          ),
          end !== undefined && text(end, TYPE.label, TONE.muted),
        ],
        { gap: 14, align: "center" },
      ),
    ],
  });
