import { compactMarkUrl } from "../frame/silhouettes";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, image, text, type UiBox, type UiNode } from "@/three/ui/ui-node";
import { type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { nativeRingConstants as rules, type VeilBossStanding } from "@bibliothecadao/eternum/game-client";
import { formatExact, sharedWords } from "@bibliothecadao/types";

export type VeilBossWorths = Pick<VeilBossStanding, "kind" | "now" | "most" | "tickSeconds">;

const SIGN = 24;

export const bossToday = ({ kind, now }: VeilBossWorths, dimmed: boolean, look: HudLook): UiNode[] => [
  kitOf(look).chip(words.veilBoss.powerOf[kind](now.power), {
    iconUrl: compactMarkUrl("skull"),
    tint: dimmed ? "muted" : "gold",
  }),
  kitOf(look).chip(formatExact(now.fragments), {
    iconUrl: compactMarkUrl("fragment"),
    label: sharedWords.fragments.other,
    tint: dimmed ? "muted" : "good",
  }),
];

export const bossWorths = (
  boss: VeilBossWorths,
  standing: { art: IconMeaning; troops: number },
  expanded: boolean,
  look: HudLook,
): UiBox => {
  const { kind, now, most, tickSeconds } = boss;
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
  return column(
    [
      kitOf(look).list({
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
          title: "",
          figures: [words.veilBoss.now, words.veilBoss.most],
        },
        visibleRows: rows.length,
        rowHeight: look.control,
      }),
      text(words.veilBoss.wins[kind](now.power, tickSeconds), type.labelStrong, tone.ink, { element: { tag: "p" } }),
      ...(expanded ? bossRules(look) : []),
    ],
    { gap: 8 },
  );
};

const BOSS_FACTS: readonly { sign: IconMeaning; line: string }[] = [
  {
    sign: "skull",
    get line() {
      return words.veilBoss.against;
    },
  },
  {
    sign: "beasts",
    get line() {
      return words.veilBoss.grows(
        rules.VEIL_BOSS_TROOPS_PER_POINT,
        (rules.VEIL_BOSS_TROOPS_PER_POINT * 100) / rules.VEIL_BOSS_FIRST_RING_PERCENT,
      );
    },
  },
  {
    sign: "flag",
    get line() {
      return words.veilBoss.outpost;
    },
  },
];

const bossRules = (look: HudLook) =>
  BOSS_FACTS.map(({ sign, line }) =>
    kitOf(look).listRow({
      key: sign,
      lead: [image(iconUrl(sign), SIGN)],
      title: kitOf(look).paragraph({ parts: [line] }),
    }),
  );
