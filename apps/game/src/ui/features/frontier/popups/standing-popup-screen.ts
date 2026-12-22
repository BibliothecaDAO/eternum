import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, image, row, stack, text, type UiBox } from "@/three/ui/ui-node";
import { overPage } from "@/three/ui/ui-window";
import type { StandingPrompt } from "@/shell/standing-prompts";
import { type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { type Painting, paintingFile } from "@/ui/design-system/kit/paintings";
import { words } from "@/ui/design-system/kit/words";

export interface StandingPopup {
  prompt: StandingPrompt;
  title: string;
  painting: Painting;
  focus: readonly [x: number, y: number];
  medal: IconMeaning;
  lines: readonly { text: string; strong?: boolean }[];
  action?: { label: string; icon?: IconMeaning; busy?: string; press: () => void };
  dismiss?: string;
  close: () => void;
}

const CARD_WIDTH = 400;
const PAGE_MARGIN = 16;
const ART_HEIGHT = 160;
const MEDAL_SIZE = 76;
const MEDAL_ICON_SIZE = 52;
const MEDAL_BELOW_ART = 36;
const BODY_TOP = 44;

export const standingPopupScreen = (popup: StandingPopup, look: HudLook, page: { width: number; height: number }) =>
  overPage({ ...page, phone: false }, standingPopupCard(popup, look, page), popup.close);

const standingPopupCard = (popup: StandingPopup, look: HudLook, page: { width: number; height: number }): UiBox => {
  const width = Math.min(CARD_WIDTH, page.width - PAGE_MARGIN * 2);
  const card = column(
    [
      column([popupArt(popup, look, width - 2), popupWords(popup, look)], { scroll: {} }),
      kitOf(look).rule(),
      popupFoot(popup, look),
    ],
    {
      width,
      maxHeight: page.height - PAGE_MARGIN * 2,
      pad: [1, 1, 1, 1],
      element: {
        tag: "section",
        label: popup.title,
        attributes: {
          role: "dialog",
          "aria-modal": "true",
          tabindex: "-1",
          "data-standing-popup": popup.prompt,
        },
      },
    },
  );
  return kitOf(look).plate(card);
};

const popupArt = ({ painting, focus, medal }: StandingPopup, look: HudLook, width: number): UiBox => {
  const { art, plate } = kitOf(look);
  const medalMark = row([image(iconUrl(medal, 128), MEDAL_ICON_SIZE)], {
    width: MEDAL_SIZE,
    height: MEDAL_SIZE,
    align: "center",
    justify: "center",
    offset: [(width - MEDAL_SIZE) / 2, ART_HEIGHT + MEDAL_BELOW_ART - MEDAL_SIZE],
  });
  return stack(
    [art(paintingFile(painting), { width, height: ART_HEIGHT, focus }), plate(medalMark, { face: "round" })],
    { width, height: ART_HEIGHT + BODY_TOP },
  );
};

const popupWords = ({ title, lines }: StandingPopup, { type, tone }: HudLook): UiBox =>
  column(
    [
      text(title, type.title, tone.accent, { align: "center", element: { tag: "h2" } }),
      ...lines.map((line) =>
        text(line.text, type.body, line.strong ? tone.ink : tone.muted, {
          align: "center",
          element: { tag: "p", attributes: { "data-popup-line": "" } },
        }),
      ),
    ],
    { gap: 8, pad: [0, 16, 16, 16], align: "center" },
  );

const popupFoot = ({ action, dismiss = words.notNow, close }: StandingPopup, look: HudLook): UiBox => {
  const { button } = kitOf(look);
  const grow = look.phone ? 1 : undefined;
  const buttons = action
    ? [
        button(dismiss, close),
        !look.phone && column([], { grow: 1 }),
        button(action.label, action.press, {
          kind: "primary",
          iconUrl: action.icon && iconUrl(action.icon),
          busy: action.busy,
          grow,
        }),
      ]
    : [!look.phone && column([], { grow: 1 }), button(words.ok, close, { kind: "primary", grow })];
  return row(buttons, { gap: 8, pad: [12, 16, 12, 16], align: "center" });
};
