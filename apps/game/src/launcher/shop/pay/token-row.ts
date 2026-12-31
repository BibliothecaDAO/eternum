import { windowKit } from "@/three/game-ui/window-kit";
import { icon } from "@/three/ui/ui-kit";
import { column, row, text, type UiBox, type UiNode } from "@/three/ui/ui-node";
import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import { type IconMeaning } from "@/ui/design-system/icon-meaning";
import { shortAddress } from "@/ui/design-system/kit/address";
import { words } from "@/ui/design-system/kit/words";

const TOKEN_ICON = 32;
const CHAIN_ICON = 18;
const LINE_HEIGHT = 54;

export const payingFrom = (name: string, address: string, change: (() => void) | null): UiBox =>
  row(
    [
      column(
        [
          text(name, windowKit().look.type.strong, windowKit().look.tone.ink, { lines: 1 }),
          text(shortAddress(address), windowKit().look.type.label, windowKit().look.tone.muted, { lines: 1 }),
        ],
        { gap: 2, shrink: true },
      ),
      windowKit().button(words.fragmentsPage.walletPay.switchWallet, change, {
        size: "small",
        disabled: change === null,
      }),
    ],
    { gap: 10, align: "center", justify: "between" },
  );

interface TokenRow {
  key: string;
  icon: IconMeaning;
  chain?: IconMeaning;
  title: string;
  detail?: string;
  price?: string;
  chosen: boolean;
  disabled: boolean;
  choose: () => void;
}

export const tokenRow = ({
  key,
  icon: mark,
  chain,
  title,
  detail,
  price,
  chosen,
  disabled,
  choose,
}: TokenRow): UiNode =>
  windowKit().panel({
    key,
    face: chosen ? "lit" : "bare",
    height: LINE_HEIGHT,
    justify: "center",
    pad: [4, 12, 4, 10],
    press: choose,
    disabled,
    voice: "click",
    attributes: {
      "aria-pressed": String(chosen),
      "data-pay-token": key,
      ...(detail !== undefined && { "data-pay-held": detail }),
    },
    body: [
      row(
        [
          icon(courtIcon(mark), TOKEN_ICON, disabled ? 0.5 : 1),
          chain && icon(courtIcon(chain), CHAIN_ICON, disabled ? 0.5 : 1),
          column(
            [
              text(
                title,
                windowKit().look.type.strong,
                chosen
                  ? windowKit().look.tone.gold
                  : disabled
                    ? windowKit().look.tone.muted
                    : windowKit().look.tone.ink,
                { lines: 1 },
              ),
              detail !== undefined &&
                text(detail, windowKit().look.type.label, windowKit().look.tone.muted, { lines: 1 }),
            ],
            { grow: 1 },
          ),
          price !== undefined && text(price, windowKit().look.type.strong, windowKit().look.tone.ink),
        ],
        { gap: 10, align: "center" },
      ),
    ],
  });
