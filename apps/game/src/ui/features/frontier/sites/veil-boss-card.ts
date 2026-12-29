import type { FrameSpace } from "@/three/game-ui/frame-places";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, image, row, text, type UiBox, type UiChildren, type UiNode } from "@/three/ui/ui-node";
import { type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { nativeRingConstants as rules, type VeilBossStanding } from "@bibliothecadao/eternum/game-client";
import { formatExact, sharedWords, VEIL_BOSSES } from "@bibliothecadao/types";

import { TARGET_MARKS } from "./site-marks";

export type VeilBossWorths = Pick<VeilBossStanding, "kind" | "now" | "most" | "tickSeconds">;

const SIGN = 24;

export const bossHelpButton = (openHelp: () => void, look: HudLook): UiBox =>
  kitOf(look).iconButton(TARGET_MARKS.VeilBoss.word, iconUrl("help"), openHelp, { size: "small" });

export const bossPowerLine = ({ kind, now }: VeilBossWorths, openHelp: () => void, look: HudLook): UiBox => {
  const { type, tone } = look;
  return row(
    [
      image(iconUrl("skull"), SIGN),
      text(words.veilBoss.power, type.body, tone.ink),
      text(words.veilBoss.powerOf[kind](now.power), type.strong, tone.gold),
      bossHelpButton(openHelp, look),
    ],
    { gap: 8, align: "center" },
  );
};

export const bossToday = ({ kind, now }: VeilBossWorths, dimmed: boolean, look: HudLook): UiNode[] => [
  kitOf(look).chip(words.veilBoss.powerOf[kind](now.power), {
    iconUrl: iconUrl("skull"),
    tint: dimmed ? "muted" : "gold",
  }),
  kitOf(look).chip(formatExact(now.fragments), {
    iconUrl: iconUrl("fragment"),
    label: sharedWords.fragments.other,
    tint: dimmed ? "muted" : "good",
  }),
];

export const bossWorths = (
  { kind, now, most }: VeilBossWorths,
  standing: { art: IconMeaning; troops: number },
  openHelp: (() => void) | undefined,
  look: HudLook,
): UiBox => {
  const { type, tone } = look;
  const rows = [
    { sign: standing.art, name: words.troops, now: formatExact(standing.troops), most: formatExact(most.troops) },
    {
      sign: "skull" as const,
      name: words.veilBoss.power,
      now: words.veilBoss.powerOf[kind](now.power),
      most: words.veilBoss.powerOf[kind](most.power),
    },
    {
      sign: "fragment" as const,
      name: sharedWords.fragments.other,
      now: formatExact(now.fragments),
      most: formatExact(most.fragments),
    },
  ];
  return kitOf(look).list({
    key: "boss-worths",
    entries: rows,
    rowOf: ({ sign, name }) => ({
      key: name,
      lead: [image(iconUrl(sign), SIGN)],
      title: name,
    }),
    figuresOf: (worth) => [
      { value: worth.now, label: words.veilBoss.now, tint: "gold", strong: true },
      { value: worth.most, label: words.veilBoss.most, tint: "muted", strong: true },
    ],
    heads: {
      title: row([text(VEIL_BOSSES[kind].name, type.label, tone.muted), openHelp && bossHelpButton(openHelp, look)], {
        gap: 8,
        align: "center",
      }),
      figures: [words.veilBoss.now, words.veilBoss.most],
    },
    visibleRows: rows.length,
    rowHeight: look.control,
  });
};

export const bossWins = ({ kind, now, tickSeconds }: VeilBossWorths, { type, tone }: HudLook): UiNode =>
  text(words.veilBoss.wins[kind](now.power, tickSeconds), type.labelStrong, tone.ink, { element: { tag: "p" } });

const BOSS_FACTS: readonly { sign: IconMeaning; line: string }[] = [
  { sign: "skull", line: words.veilBoss.against },
  {
    sign: "beasts",
    line: words.veilBoss.grows(
      rules.VEIL_BOSS_TROOPS_PER_POINT,
      (rules.VEIL_BOSS_TROOPS_PER_POINT * 100) / rules.VEIL_BOSS_FIRST_RING_PERCENT,
    ),
  },
  { sign: "flag", line: words.veilBoss.outpost },
];

export const bossHelp = (close: () => void, today: UiChildren, { look, width, height }: FrameSpace): UiBox =>
  kitOf(look).frame({
    title: TARGET_MARKS.VeilBoss.word,
    banner: { eyebrow: words.mapView, artUrl: iconUrl(TARGET_MARKS.VeilBoss.icon, 128), painting: "frontier-mist" },
    closing: { label: words.close, iconUrl: iconUrl("close"), close },
    width,
    maxHeight: height,
    attributes: { "data-kit-sheet": "" },
    body: [
      column(
        [
          ...today,
          ...BOSS_FACTS.map(({ sign, line }) =>
            kitOf(look).listRow({
              key: sign,
              lead: [image(iconUrl(sign), SIGN)],
              title: kitOf(look).paragraph({ parts: [line] }),
            }),
          ),
        ],
        { gap: 8 },
      ),
    ],
  });
