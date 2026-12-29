import { type MatchPage, matchWindow } from "@/three/game-ui/frame-places";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { heightWithin } from "@/three/ui/ui-layout";
import { column, image, row, text, type UiBox, type UiNode } from "@/three/ui/ui-node";
import { overPage } from "@/three/ui/ui-window";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import type { CardSize } from "@/utils/card-image";

interface ShareVerb {
  word: string;
  press: () => void;
  busy: boolean;
}

export interface DayShareView {
  card: { size: CardSize; url: string | null; told: string };
  hint: string;
  tally: string | null;
  failed: string | null;
  share: ShareVerb | null;
  take: ShareVerb;
  post: ShareVerb;
  close: () => void;
}

const NARROWEST = 480;
const LEAST_PICTURE = 160;
const PHONE_MARGIN = 20;
const ROUND = 12;

export const dayShareScreen = (view: DayShareView, look: HudLook, page: MatchPage): UiBox => {
  const { page: over, width: available, height: tallest } = matchWindow(page, look.phone);
  const width = look.phone ? Math.min(1200, page.width - PHONE_MARGIN) : available;
  const [, right, , left] = look.window.bodyPad;
  const besideThePicture = right + left;
  const { size } = view.card;
  const bare = heightWithin(shareSheet(view, look, null, width, tallest), width);
  const height = Math.max(
    LEAST_PICTURE,
    Math.min(tallest - bare, ((width - besideThePicture) * size.height) / size.width),
  );
  const picture = { width: Math.floor((height * size.width) / size.height), height: Math.floor(height) };
  return overPage(over, shareSheet(view, look, cardPicture(view, picture, look), width, tallest), view.close);
};

const shareSheet = (
  view: DayShareView,
  look: HudLook,
  picture: UiNode | null,
  width: number,
  maxHeight: number,
): UiBox => {
  const { frame, notice } = kitOf(look);
  const { type, tone } = look;
  return frame({
    title: words.dayShare.share,
    banner: { eyebrow: words.realm, artUrl: iconUrl("share", 128), painting: "season-citadel" },
    closing: { label: words.close, iconUrl: iconUrl("close"), close: view.close },
    width,
    maxHeight,
    body: [
      column(
        [
          row([picture], { justify: "center" }),
          view.tally !== null && text(view.tally, type.label, tone.gold, { align: "end" }),
          text(view.hint, type.label, tone.muted, { align: look.phone ? "center" : "end" }),
          view.failed !== null && notice({ tint: "bad", line: view.failed, urgent: true }),
        ],
        { gap: 8 },
      ),
    ],
    actions: verbsOf(view, look, width),
  });
};

const cardPicture = (
  { card: { url, told }, failed }: DayShareView,
  { width, height }: CardSize,
  look: HudLook,
): UiBox =>
  url === null
    ? kitOf(look).panel({
        face: "well",
        body: [
          row([failed === null && text(words.share.making, look.type.label, look.tone.muted)], {
            width,
            height,
            align: "center",
            justify: "center",
          }),
        ],
      })
    : row([image(url, width, { height, radius: ROUND })], {
        element: { tag: "div", label: told, attributes: { role: "img", "data-shared-card": "" } },
      });

const verbsOf = ({ share, take, post }: DayShareView, look: HudLook, width: number): UiBox[] => {
  const steps = [
    verb(take, look, { iconUrl: iconUrl("copy"), step: 1 }),
    verb(post, look, { iconUrl: iconUrl("brand-x"), step: 2, isMain: !share }),
  ];
  if (!look.phone) return steps;
  const inARow = width >= NARROWEST;
  return [
    column(
      [
        share && verb(share, look, { iconUrl: iconUrl("share"), isMain: true }),
        ...(inARow ? [row(steps, { gap: 8 })] : steps),
      ],
      { gap: 8, grow: 1 },
    ),
  ];
};

const verb = (
  { word, press, busy }: ShareVerb,
  look: HudLook,
  { iconUrl, step, isMain = false }: { iconUrl: string; step?: number; isMain?: boolean },
): UiBox => {
  const { badge, button } = kitOf(look);
  return button(word, press, {
    kind: isMain ? "primary" : "secondary",
    iconUrl,
    busy: busy ? words.share.making : undefined,
    end: step === undefined ? undefined : badge({ word: String(step), tint: "ink" }),
    grow: look.phone ? 1 : undefined,
  });
};
