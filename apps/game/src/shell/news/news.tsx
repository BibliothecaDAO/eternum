import { useEffect } from "react";

import { Icon } from "@/ui/design-system/icon";
import { AppLink, AppPanel } from "@/ui/design-system/kit/app-elements";
import { DOCS_ADDRESS } from "@/config/app-address";
import { NEWS_WORDS, WORDS } from "@/ui/design-system/kit/words";

import { PageFrame } from "../frame/page-frame";
import { patchNotes } from "../generated/patch-notes";
import { markNewestNoteRead } from "./newest-note";
import type { PatchNote } from "./patch-note";
import { changedSections, PatchHead, PatchSection } from "./patch-notes";

export const WhatsNewPage = () => {
  useEffect(markNewestNoteRead, []);
  return (
    <PageFrame title={WORDS.whatsNew}>
      <div className="flex flex-col gap-10">
        {patchNotes.map((note, index) => (
          <Release key={note.date} note={note} newest={index === 0} />
        ))}
      </div>
    </PageFrame>
  );
};

const Release = ({ note, newest }: { note: PatchNote; newest: boolean }) => (
  <article className="flex flex-col gap-4" aria-label={note.title} data-reading>
    <AppPanel icon="book" title={note.title} cue={newest ? <FullRulesLink /> : undefined}>
      <PatchHead note={note} />
    </AppPanel>
    {changedSections(note).map((mode) => (
      <PatchSection key={mode} note={note} mode={mode} />
    ))}
  </article>
);

const FullRulesLink = () => (
  <AppLink to={DOCS_ADDRESS} className="flex items-center gap-2 text-app-strong text-app-ink hover:underline">
    {NEWS_WORDS.fullRules}
    <Icon name="external-link" size={18} />
  </AppLink>
);
