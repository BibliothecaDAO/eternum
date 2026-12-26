import { button, icon, panel, TONE, TYPE } from "@/three/ui/ui-kit";
import { column, row, text, type UiBox, type UiNode } from "@/three/ui/ui-node";
import { type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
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
          text(name, TYPE.strong, TONE.ink, { lines: 1 }),
          text(shortAddress(address), TYPE.label, TONE.muted, { lines: 1 }),
        ],
        { gap: 2, shrink: true },
      ),
      button(words.fragmentsPage.walletPay.switchWallet, change, {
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
  panel({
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
          icon(iconUrl(mark), TOKEN_ICON, disabled ? 0.5 : 1),
          chain && icon(iconUrl(chain), CHAIN_ICON, disabled ? 0.5 : 1),
          column(
            [
              text(title, TYPE.strong, chosen ? TONE.gold : disabled ? TONE.muted : TONE.ink, { lines: 1 }),
              detail !== undefined && text(detail, TYPE.label, TONE.muted, { lines: 1 }),
            ],
            { grow: 1 },
          ),
          price !== undefined && text(price, TYPE.strong, TONE.ink),
        ],
        { gap: 10, align: "center" },
      ),
    ],
  });
