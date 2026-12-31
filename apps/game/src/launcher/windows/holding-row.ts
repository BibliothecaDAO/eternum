import { heldText, type Holding, symbolOf } from "@/shell/profile/wallet-holdings";
import { PAY_TOKEN_ICONS } from "@/shell/shop/pay-tokens";
import { windowKit } from "@/three/game-ui/window-kit";
import { icon } from "@/three/ui/ui-kit";
import { text, type UiBox } from "@/three/ui/ui-node";
import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import { words } from "@/ui/design-system/kit/words";

const TOKEN_ICON = 32;
const ARROW = 18;

export const holdingRow = (holding: Holding, { open, choose, chosen, worth }: HoldingRowOptions = {}): UiBox =>
  windowKit().listRow({
    key: holding.key,
    lead: [icon(courtIcon(PAY_TOKEN_ICONS[holding.key]), TOKEN_ICON)],
    title: symbolOf(holding),
    detail: worth ?? (open && words.wallet.inWallet(heldText(holding), symbolOf(holding))),
    end: [
      open
        ? icon(courtIcon("arrow-right"), ARROW)
        : text(heldText(holding), windowKit().look.type.strong, windowKit().look.tone.ink),
    ],
    press: open ?? choose,
    chosen,
    attributes: { "data-wallet-holding": holding.key },
  });

interface HoldingRowOptions {
  open?: () => void;
  choose?: () => void;
  chosen?: boolean;
  worth?: string;
}
