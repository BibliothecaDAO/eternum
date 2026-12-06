import { formatContentDay } from "@bibliothecadao/types";
import { Fragment } from "react";

import { Icon } from "@/ui/design-system/icon";
import { AppPanel, AppRow } from "@/ui/design-system/kit/app-elements";
import type { Painting } from "@/ui/design-system/kit/paintings";
import { NEWS_WORDS } from "@/ui/design-system/kit/words";

import { ageOf } from "../play/ages";
import { PATCH_KINDS, PATCH_MODES, type PatchChange, type PatchMode, type PatchNote } from "./patch-note";

/** A section's name and painting: All modes on the app's landscape, a mode on its age's. */
const patchSection = (mode: PatchMode): { name: string; painting: Painting } =>
  mode === "all" ? { name: NEWS_WORDS.allModes, painting: "brooding-plains" } : ageOf(mode);

/** The sections a release changed, in their order. */
export const changedSections = (note: PatchNote): PatchMode[] =>
  PATCH_MODES.filter((mode) => note.modes[mode].length > 0);

export const PatchHead = ({ note }: { note: PatchNote }) => (
  <header className="flex flex-col gap-1">
    <span className="text-app-label text-app-muted">{formatContentDay(note.date)}</span>
    <p className="text-app-body text-app-ink">{note.summary}</p>
  </header>
);

export const PatchChanges = ({ changes }: { changes: readonly PatchChange[] }) => (
  <>
    {PATCH_KINDS.map((kind) => {
      const ofKind = changes.filter((change) => change.kind === kind);
      return ofKind.length === 0 ? null : (
        <section key={kind} aria-label={NEWS_WORDS.kinds[kind]}>
          <h4 className="px-5 pb-1 pt-3 text-app-label text-app-muted">{NEWS_WORDS.kinds[kind]}</h4>
          {ofKind.map((change, index) => (
            <Fragment key={`${change.group ?? ""}:${change.title}`}>
              {startsGroup(ofKind, index) && (
                <h5 className="px-5 pb-1 pt-2 text-app-label text-app-ink">{change.group}</h5>
              )}
              <AppRow
                lead={<Icon name={change.icon} size={32} />}
                title={change.title}
                detail={change.line}
                trail={
                  change.from !== undefined && change.to !== undefined ? (
                    <PatchMove from={change.from} to={change.to} />
                  ) : undefined
                }
              />
            </Fragment>
          ))}
        </section>
      );
    })}
  </>
);

const startsGroup = (changes: readonly PatchChange[], index: number): boolean =>
  changes[index]!.group !== undefined && changes[index]!.group !== changes[index - 1]?.group;

/** A number that moved: the old one struck, then the new. */
export const PatchMove = ({ from, to }: { from: string; to: string }) => (
  <span className="flex items-center gap-1 whitespace-nowrap">
    <s className="text-app-muted">{from}</s>
    <Icon name="arrow-right" size={16} />
    <b className="text-app-ink">{to}</b>
  </span>
);

/** One section of a release under its painted head: its name, then its changes. */
export const PatchSection = ({ note, mode }: { note: PatchNote; mode: PatchMode }) => {
  const section = patchSection(mode);
  return (
    <AppPanel title={section.name} painting={section.painting} flush>
      <PatchChanges changes={note.modes[mode]} />
    </AppPanel>
  );
};
