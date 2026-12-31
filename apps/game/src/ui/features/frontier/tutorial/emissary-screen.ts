import type { AspectId } from "@bibliothecadao/types";

import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, image, row, text, type UiBox } from "@/three/ui/ui-node";
import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import { type IconMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { questDone } from "../day/quest-panel-screen";
import { HUD_PART } from "../frame/frame-marks";
import { OPENING } from "../opening/opening";
import { ASPECT_EMISSARY_PORTRAITS } from "./aspect-emissaries";

export type EmissaryForm = "card" | "strip" | "reminder";

type OpeningTopic = keyof typeof words.opening.overview;

interface Overview {
  finishHeight?: number;
  start: () => void;
}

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
  action: string | undefined;
  completed: boolean;
  givesRoom: boolean;
  saidOnCard: boolean;
  skipping: { asked: boolean; ask: () => void; keep: () => void; skip: () => void } | null;
  attributes: Readonly<Record<string, string>>;
  overview?: Overview;
  progress: { current: number; total: number } | null;
  shortcut?: { label: string; spoken?: string; press: () => void };
  unfold: () => void;
  close: () => void;
}

export const lessonPictures = (aspect: AspectId): readonly string[] => [
  courtIcon(ASPECT_EMISSARY_PORTRAITS[aspect], 64),
  courtIcon(ASPECT_EMISSARY_PORTRAITS[aspect], 256),
];

export const emissaryScreen = (lesson: EmissaryLesson, look: HudLook, width: number, height?: number): UiBox => {
  const kit = kitOf(look);
  const { type, tone } = look;
  const { progress, shortcut, overview, skipping } = lesson;
  const expanded = lesson.form === "card";
  const asking = skipping?.asked;
  if (overview)
    return kit.panel({
      face: "bare",
      section: true,
      label: words.opening.overviewLabel,
      attributes: { ...HUD_PART, ...lesson.attributes, "data-opening-overview": "" },
      width,
      maxHeight: height,
      pad: [12, 12, 12, 12],
      gap: 12,
      body: [
        raceGuide(overview.finishHeight, look),
        { ...kit.button(words.opening.start, overview.start, { kind: "primary" }), height: 44 },
      ],
    });
  return kit.panel({
    face: "bare",
    section: true,
    label: `${lesson.speaker}: ${lesson.title}`,
    attributes: { ...HUD_PART, ...lesson.attributes },
    width,
    maxHeight: height,
    pad: [8, 12, 10, 12],
    gap: 6,
    layer: expanded ? { modal: false, close: asking ? skipping.keep : lesson.unfold, closesOutside: false } : undefined,
    body: [
      lessonHeading(lesson, look),
      progress &&
        kit.bar({
          label: words.opening.step(progress.current, progress.total),
          max: progress.total,
          value: lesson.completed ? progress.current : progress.current - 1,
          gain: lesson.completed ? 0 : 1,
          segment: progress.total,
          height: 4,
        }),
      !lesson.completed &&
        !progress &&
        !shortcut &&
        !asking && { ...kit.button(words.ok, lesson.close, { kind: "primary" }), height: 44 },
      shortcut && {
        ...kit.button(shortcut.label, shortcut.press, { spoken: shortcut.spoken, kind: "primary" }),
        height: 44,
      },
      expanded &&
        column(
          [
            lesson.line && text(lesson.line, type.body, tone.ink),
            !asking && lesson.sight && lesson.sight !== lesson.line && text(lesson.sight, type.strong, tone.ink),
            skipping &&
              row(
                [
                  kit.button(words.opening.skipTutorial, asking ? skipping.skip : skipping.ask, {
                    kind: "quiet",
                    size: "small",
                  }),
                  asking && kit.button(words.opening.keepTutorial, skipping.keep, { size: "small" }),
                ],
                { gap: 6, wrap: true, justify: "end" },
              ),
          ],
          { key: "lesson-detail", gap: 6, scroll: {} },
        ),
    ],
  });
};

const lessonHeading = (lesson: EmissaryLesson, look: HudLook): UiBox => {
  const { type, tone } = look;
  const { picture, aspect, shownTitle, completed, form } = lesson;
  const expanded = form === "card";
  const portrait = picture ?? (expanded ? ASPECT_EMISSARY_PORTRAITS[aspect] : null);
  const art = portrait && image(courtIcon(portrait, expanded ? 256 : 64), 44);
  const show = !completed && !expanded;
  return row(
    [
      art &&
        (show
          ? kitOf(look).panel({ face: "bare", label: words.opening.showLesson, press: lesson.unfold, body: [art] })
          : art),
      column([text(shownTitle, type.strong, completed ? tone.good : tone.gold), instruction(lesson, look)], {
        grow: 1,
        gap: 2,
      }),
      !art &&
        show &&
        kitOf(look).iconButton(words.opening.showLesson, courtIcon("info"), lesson.unfold, {
          kind: "quiet",
          size: "small",
        }),
      completed &&
        kitOf(look).panel({
          face: "bare",
          label: words.close,
          press: lesson.close,
          body: [questDone(words.opening.completedLabel, look)],
        }),
    ],
    { gap: 6, align: "center" },
  );
};

const instruction = (lesson: EmissaryLesson, { type, tone, phone }: HudLook): UiBox | null => {
  const { form, folded, action, line } = lesson;
  if (form === "strip") return line ? column([text(line, type.labelStrong, tone.ink)]) : null;
  if (form === "reminder") {
    if (phone ? lesson.givesRoom : lesson.saidOnCard) return null;
    if (folded)
      return column(
        folded.map((part) => text(part, type.labelStrong, tone.ink)),
        {
          element: { tag: "span", attributes: { "data-tutorial-sight": "" } },
        },
      );
  }
  return action
    ? column([text(action, type.labelStrong, tone.ink)], {
        element: { tag: "span", attributes: { "data-tutorial-action": "" } },
      })
    : null;
};

const raceGuide = (finishHeight: number | undefined, { type, tone }: HudLook): UiBox => {
  const topics = words.opening.overview;
  return column(
    [
      finishHeight !== undefined &&
        column(
          [
            text(words.seasonBoard.firstTo(finishHeight), type.strong, tone.gold),
            text(words.seasonBoard.raise, type.body, tone.ink),
          ],
          { gap: 2 },
        ),
      ...(Object.keys(topics) as OpeningTopic[]).map((topic) => {
        const { title, line } = topics[topic];
        return row(
          [
            image(courtIcon(OPENING[topic].icon), 32),
            column([text(title, type.labelStrong, tone.gold), text(line, type.label, tone.ink)], { grow: 1, gap: 2 }),
          ],
          { gap: 10, align: "center" },
        );
      }),
    ],
    { gap: 12, scroll: {} },
  );
};
