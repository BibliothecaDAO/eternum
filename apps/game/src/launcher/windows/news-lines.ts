import { formatContentDay } from "@bibliothecadao/types";

import { HOW_TO_PLAY_BY_MODE } from "@/shell/community";
import { frontierChanges, frontierNotes } from "@/shell/news/newest-note";
import { PATCH_KINDS, type PatchChange, type PatchNote } from "@/shell/news/patch-note";
import { PANE_LEAD, paneGroup, paneLine, paragraph, rule, TONE, TYPE } from "@/three/ui/ui-kit";
import { image, column, row, text, type UiBox, type UiChildren } from "@/three/ui/ui-node";
import { iconDefinition, type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

const CHANGE_ICON = 32;
const ARROW = 16;

interface OpenNote {
  open: string | null;
  toggle: (date: string) => void;
  newDate: string | null;
}

export const newsLines = (view: OpenNote): UiChildren =>
  frontierNotes.flatMap((note, index) => [index > 0 && rule(), noteLine(note, view)]);

const signOrPainting = (name: IconMeaning, size: number) =>
  image(iconUrl(name), size, { sign: iconDefinition(name).family === "Controls" });

const noteLine = (note: PatchNote, { open, toggle, newDate }: OpenNote): UiBox =>
  paneLine({
    key: note.date,
    lead: signOrPainting(frontierChanges(note)[0]!.icon, PANE_LEAD),
    title: note.title,
    detail: note.summary,
    mark: column(
      [
        note.date === newDate && text(words.inbox.isNew, TYPE.labelStrong, TONE.gold, { lines: 1 }),
        text(formatContentDay(note.date), TYPE.label, TONE.muted, { lines: 1 }),
      ],
      { align: "end" },
    ),
    fold: { open: open === note.date, toggle: () => toggle(note.date), body: () => changesOf(note) },
  });

const changesOf = (note: PatchNote): UiChildren => {
  const changes = frontierChanges(note);
  const kinds = PATCH_KINDS.map((kind) => ({ kind, told: changes.filter((change) => change.kind === kind) })).filter(
    ({ told }) => told.length > 0,
  );
  return [
    ...(kinds.length === 1
      ? changeRows(kinds[0]!.told)
      : kinds.map(({ kind, told }) => paneGroup(words.news.kinds[kind], changeRows(told)))),
    paragraph({
      parts: [{ link: words.news.fullRules, href: HOW_TO_PLAY_BY_MODE.frontier, iconUrl: iconUrl("external-link") }],
    }),
  ];
};

const changeRows = (changes: readonly PatchChange[]): UiBox[] =>
  [...Map.groupBy(changes, ({ group }) => group)].map(([system, told]) =>
    column([system !== undefined && text(system, TYPE.labelStrong, TONE.ink), ...told.map(changeRow)]),
  );

const changeRow = ({ icon: picture, title, line, from, to }: PatchChange): UiBox =>
  row(
    [
      signOrPainting(picture, CHANGE_ICON),
      column(
        [
          text(title, TYPE.labelStrong, TONE.ink),
          text(line, TYPE.label, TONE.muted),
          from !== undefined && to !== undefined && move(from, to),
        ],
        { gap: 2, grow: 1 },
      ),
    ],
    { gap: 10, pad: [4, 0, 4, 0] },
  );

const move = (from: string, to: string): UiBox =>
  row(
    [text(from, TYPE.label, TONE.muted), signOrPainting("arrow-right", ARROW), text(to, TYPE.labelStrong, TONE.ink)],
    {
      gap: 4,
      align: "center",
    },
  );
