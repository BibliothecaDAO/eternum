import type { AspectId } from "@bibliothecadao/types";

import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, image, row, text, type UiBox } from "@/three/ui/ui-node";
import { aspectMeaning, type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { questClose, questDone, questLine, questPanel } from "../day/quest-panel-screen";
import { HUD_PART } from "../frame/frame-marks";
import { ASPECT_EMISSARY_PORTRAITS } from "./aspect-emissaries";

export type EmissaryForm = "card" | "strip" | "reminder";

export interface EmissaryLesson {
  form: EmissaryForm;
  aspect: AspectId;
  speaker: string;
  title: string;
  shownTitle: string;
  line: string | undefined;
  sight: string | undefined;
  folded: readonly string[] | undefined;
  picture: IconMeaning | undefined;
  action: { icon: IconMeaning; label: string } | null;
  completed: boolean;
  givesRoom: boolean;
  saidOnCard: boolean;
  skipping: { asked: boolean; ask: () => void; keep: () => void; skip: () => void } | null;
  attributes: Readonly<Record<string, string>>;
  show?: () => void;
  unfold: () => void;
  close: () => void;
}

const ACTION_ICON_SIZE = 16;
const FOLD_PORTRAIT = 46;

export const emissaryScreen = (lesson: EmissaryLesson, look: HudLook, width: number): UiBox =>
  lesson.form === "card"
    ? emissaryCard(lesson, look, width)
    : foldedLesson(
        lesson,
        look,
        lesson.form === "strip" ? stripParts(lesson, look) : reminderParts(lesson, look),
        width,
      );

const emissaryCard = (lesson: EmissaryLesson, look: HudLook, width: number): UiBox => {
  const { aspect, completed, action, sight, picture, line } = lesson;
  const { type, tone } = look;
  const skips = lesson.skipping && row(skipControls(lesson, look), { gap: 4, wrap: true });
  const taught = [
    line !== undefined && text(line, type.body, tone.ink, { shrink: true }),
    sight !== undefined && sight !== line && text(sight, type.strong, tone.ink, { shrink: true }),
    action && lessonAction(action, look),
  ];
  return questPanel(
    {
      tint: completed ? "good" : look.aspect[aspect],
      pictureUrl: iconUrl(picture ?? ASPECT_EMISSARY_PORTRAITS[aspect], 256),
      pictureWhole: picture !== undefined,
      mark: { url: iconUrl(aspectMeaning(aspect)), label: lesson.speaker },
      kicker: lesson.speaker,
      title: lesson.shownTitle,
      label: `${lesson.speaker}: ${lesson.title}`,
      controls: [!look.phone && skips, !lesson.skipping?.asked && questClose(lesson.close, look)],
      attributes: lesson.attributes,
      body: [
        questLine(
          [look.phone ? column(taught, { grow: 1, gap: 4 }) : row(taught, { grow: 1, gap: 6, align: "center" })],
          completed ? questDone(words.opening.completedLabel, look) : undefined,
        ),
        look.phone && skips,
      ],
    },
    look,
    width,
  );
};

const lessonAction = ({ icon, label }: NonNullable<EmissaryLesson["action"]>, { type, tone }: HudLook): UiBox =>
  row([image(iconUrl(icon), ACTION_ICON_SIZE), text(label, type.strong, tone.gold, { shrink: true })], {
    gap: 6,
    align: "center",
    shrink: true,
    element: { tag: "span", attributes: { "data-tutorial-action": "" } },
  });

const foldedLesson = (lesson: EmissaryLesson, look: HudLook, parts: readonly UiBox[], width: number): UiBox =>
  kitOf(look).panel({
    face: "strip",
    section: true,
    width,
    pad: isOneLine(lesson, look) ? [8, 12, 8, 12] : look.phone ? [8, 6, 10, 8] : [8, 24, 8, 24],
    label: `${lesson.speaker}: ${lesson.title}`,
    attributes: { ...HUD_PART, ...lesson.attributes },
    body: [row(parts, { gap: 8, align: "center" })],
  });

const isOneLine = ({ form, givesRoom, saidOnCard }: EmissaryLesson, look: HudLook): boolean =>
  form === "reminder" && (look.phone ? givesRoom : saidOnCard);

const titleAlone = ({ action, shownTitle }: EmissaryLesson, { type, tone }: HudLook): UiBox =>
  row(
    [
      action && image(iconUrl(action.icon), ACTION_ICON_SIZE),
      text(shownTitle, type.strong, tone.gold, { shrink: true }),
    ],
    { grow: 1, gap: 6, align: "center" },
  );

const titleOverSentence = ({ action, folded, shownTitle }: EmissaryLesson, look: HudLook): UiBox => {
  const { type, tone } = look;
  const sentence = folded === undefined ? action && lessonAction(action, look) : foldedLines(folded, look);
  return column([text(shownTitle, type.labelStrong, tone.gold, { shrink: true }), sentence], { grow: 1 });
};

const foldedLines = (lines: readonly string[], { type, tone }: HudLook): UiBox =>
  column(
    lines.map((line) => text(line, type.labelStrong, tone.ink, { shrink: true })),
    { shrink: true, element: { tag: "span", attributes: { "data-tutorial-sight": "" } } },
  );

const reminderParts = (lesson: EmissaryLesson, look: HudLook): UiBox[] => [
  foldPortrait(lesson, look),
  isOneLine(lesson, look) ? titleAlone(lesson, look) : titleOverSentence(lesson, look),
  lesson.show
    ? kitOf(look).button(words.opening.show, lesson.show, { size: "small", spoken: words.opening.showEnemy })
    : kitOf(look).iconButton(words.opening.showLesson, iconUrl("chevron-down"), lesson.unfold, {
        size: "small",
        kind: "quiet",
      }),
  questClose(lesson.close, look),
];

const stripParts = (lesson: EmissaryLesson, look: HudLook): UiBox[] => {
  const { completed, shownTitle, line, close } = lesson;
  const { type, tone } = look;
  return [
    foldPortrait(lesson, look),
    column([text(shownTitle, type.labelStrong, tone.gold), line && text(line, type.badge, tone.ink)], { grow: 1 }),
    ...(completed ? [questDone(words.opening.completedLabel, look)] : []),
    ...skipControls(lesson, look),
    ...(completed ? [questClose(close, look)] : []),
  ];
};

export const lessonPictures = (aspect: AspectId): readonly string[] => [
  iconUrl(ASPECT_EMISSARY_PORTRAITS[aspect], 64),
  iconUrl(ASPECT_EMISSARY_PORTRAITS[aspect], 256),
];

const foldPortrait = ({ aspect, picture }: EmissaryLesson, look: HudLook): UiBox =>
  kitOf(look).panel({
    face: "well",
    edge: picture ? look.tone.gold : look.aspect[aspect],
    body: [
      row([image(iconUrl(picture ?? ASPECT_EMISSARY_PORTRAITS[aspect], 64), FOLD_PORTRAIT - 4)], {
        width: FOLD_PORTRAIT,
        height: FOLD_PORTRAIT,
        align: "center",
        justify: "center",
      }),
    ],
  });

const skipControls = ({ skipping }: EmissaryLesson, look: HudLook): UiBox[] => {
  if (!skipping) return [];
  const { asked, ask, keep, skip } = skipping;
  const quiet = (label: string, press: () => void) =>
    kitOf(look).button(label, press, { kind: "quiet", size: "small" });
  return [
    quiet(words.opening.skipTutorial, asked ? skip : ask),
    ...(asked ? [quiet(words.opening.keepTutorial, keep)] : []),
  ];
};
