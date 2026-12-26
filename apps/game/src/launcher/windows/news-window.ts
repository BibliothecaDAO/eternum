import { formatContentDay } from "@bibliothecadao/types";
import { useEffect, useState } from "react";

import { DOCS_ADDRESS } from "@/config/app-address";
import { patchNotes } from "@/shell/generated/patch-notes";
import { markNewestNoteRead, useNewestNoteRead } from "@/shell/news/newest-note";
import {
  changedSections,
  PATCH_KINDS,
  type PatchChange,
  type PatchMode,
  type PatchNote,
} from "@/shell/news/patch-note";
import { ageOf } from "@/shell/play/ages";
import { button, icon, read, TONE, TYPE, paragraph, rule } from "@/three/ui/ui-kit";
import { column, row, text, type UiBox, type UiChildren, type UiNode } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { smallWindow } from "./small-window";
import { useSmallWindow } from "./window-slot";

const ACTIONS_GAP = 8;
const CHANGE_ICON = 40;
const ARROW = 16;

export const NewsWindow = ({ onClose }: { onClose: () => void }) => {
  const { note, actions } = useReleaseNotes(true);
  useSmallWindow(smallWindow({ title: words.app.whatsNew, close: onClose, body: () => [note()], actions }));
  return null;
};

export const releaseLines = ({ note, actions }: ReleaseNotes): UiChildren => [
  note(),
  row(actions, { gap: ACTIONS_GAP }),
];

export type ReleaseNotes = ReturnType<typeof useReleaseNotes>;

export const useReleaseNotes = (isOpen: boolean) => {
  const [shown, setShown] = useState(0);
  const newestRead = useNewestNoteRead();
  useEffect(() => {
    if (isOpen && !newestRead) void markNewestNoteRead();
  }, [isOpen, newestRead]);
  const browse = (label: string, to: number) =>
    button(label, () => setShown(to), { disabled: patchNotes[to] === undefined });
  return {
    note: () => release(patchNotes[shown]!),
    actions: [browse(words.news.olderUpdate, shown + 1), browse(words.news.nextUpdate, shown - 1)],
  };
};

const release = (note: PatchNote): UiBox =>
  column(
    [
      text(note.title, TYPE.heading, TONE.gold, { element: { tag: "h2" } }),
      text(formatContentDay(note.date), TYPE.label, TONE.muted),
      read(note.summary),
      ...changedSections(note).map((mode) => section(note, mode)),
      paragraph({
        parts: [{ link: words.news.fullRules, href: DOCS_ADDRESS, iconUrl: iconUrl("external-link") }],
      }),
    ],
    { key: note.date, gap: 12, element: { tag: "article", label: note.title } },
  );

const sectionName = (mode: PatchMode): string => (mode === "all" ? words.news.allModes : ageOf(mode).name);

const section = (note: PatchNote, mode: PatchMode): UiBox =>
  column(
    [
      text(sectionName(mode), TYPE.strong, TONE.gold, { element: { tag: "h2" } }),
      ...PATCH_KINDS.flatMap((kind) => {
        const changes = note.modes[mode].filter((change) => change.kind === kind);
        return changes.length > 0 ? [rule({ word: words.news.kinds[kind] }), ...changesOf(changes)] : [];
      }),
    ],
    { key: mode, gap: 12, element: { tag: "section", label: sectionName(mode) } },
  );

const changesOf = (changes: readonly PatchChange[]): UiNode[] =>
  changes.flatMap((change, index) => [
    ...(change.group && change.group !== changes[index - 1]?.group
      ? [text(change.group, TYPE.labelStrong, TONE.ink)]
      : []),
    changeRow(change),
  ]);

const changeRow = ({ icon: picture, title, line, from, to }: PatchChange): UiBox =>
  row(
    [
      icon(iconUrl(picture), CHANGE_ICON),
      column(
        [
          text(title, TYPE.strong, TONE.ink),
          text(line, TYPE.label, TONE.muted),
          from !== undefined && to !== undefined && move(from, to),
        ],
        { gap: 4, grow: 1 },
      ),
    ],
    { gap: 12 },
  );

const move = (from: string, to: string): UiBox =>
  row([text(from, TYPE.label, TONE.muted), icon(iconUrl("arrow-right"), ARROW), text(to, TYPE.labelStrong, TONE.ink)], {
    gap: 4,
    align: "center",
  });
