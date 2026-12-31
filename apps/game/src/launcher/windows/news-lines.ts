import { formatContentDay } from "@bibliothecadao/types";

import { HOW_TO_PLAY_BY_MODE } from "@/shell/community";
import { frontierChanges, frontierNotes } from "@/shell/news/newest-note";
import { PATCH_KINDS, type PatchChange, type PatchNote } from "@/shell/news/patch-note";
import { windowKit } from "@/three/game-ui/window-kit";
import { PANE_LEAD } from "@/three/ui/ui-kit";
import { image, column, row, text, type UiBox, type UiChildren } from "@/three/ui/ui-node";
import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import type { IconMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

const CHANGE_ICON = 32;
const ARROW = 16;

interface OpenNote {
  open: string | null;
  toggle: (date: string) => void;
  newDate: string | null;
}

export const newsLines = (view: OpenNote): UiChildren =>
  frontierNotes.flatMap((note, index) => [index > 0 && windowKit().rule(), noteLine(note, view)]);

const signOrPainting = (name: IconMeaning, size: number) => {
  const url = courtIcon(name);
  return image(url, size, { sign: url.startsWith("data:image/svg+xml,") });
};

const noteLine = (note: PatchNote, { open, toggle, newDate }: OpenNote): UiBox =>
  windowKit().paneLine({
    key: note.date,
    lead: signOrPainting(frontierChanges(note)[0]!.icon, PANE_LEAD),
    title: note.title,
    detail: note.summary,
    mark: column(
      [
        note.date === newDate &&
          text(words.inbox.isNew, windowKit().look.type.labelStrong, windowKit().look.tone.gold, { lines: 1 }),
        text(formatContentDay(note.date), windowKit().look.type.label, windowKit().look.tone.muted, { lines: 1 }),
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
      : kinds.map(({ kind, told }) => windowKit().paneGroup(words.news.kinds[kind], changeRows(told)))),
    windowKit().paragraph({
      parts: [{ link: words.news.fullRules, href: HOW_TO_PLAY_BY_MODE.frontier, iconUrl: courtIcon("external-link") }],
    }),
  ];
};

const changeRows = (changes: readonly PatchChange[]): UiBox[] =>
  [...Map.groupBy(changes, ({ group }) => group)].map(([system, told]) =>
    column([
      system !== undefined && text(system, windowKit().look.type.labelStrong, windowKit().look.tone.ink),
      ...told.map(changeRow),
    ]),
  );

const changeRow = ({ icon: picture, title, line, from, to }: PatchChange): UiBox =>
  row(
    [
      signOrPainting(picture, CHANGE_ICON),
      column(
        [
          text(title, windowKit().look.type.labelStrong, windowKit().look.tone.ink),
          text(line, windowKit().look.type.label, windowKit().look.tone.muted),
          from !== undefined && to !== undefined && move(from, to),
        ],
        { gap: 2, grow: 1 },
      ),
    ],
    { gap: 10, pad: [4, 0, 4, 0] },
  );

const move = (from: string, to: string): UiBox =>
  row(
    [
      text(from, windowKit().look.type.label, windowKit().look.tone.muted),
      signOrPainting("arrow-right", ARROW),
      text(to, windowKit().look.type.labelStrong, windowKit().look.tone.ink),
    ],
    {
      gap: 4,
      align: "center",
    },
  );
