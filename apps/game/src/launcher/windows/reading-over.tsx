import { type ReactNode, Suspense, useState } from "react";

import { type LegalPage, legalPageAt } from "@/shell/legal-pages";
import { lazyComponent } from "@/utils/lazy-component";

import { openInNewTab } from "./link-lines";

const ReadingWindow = lazyComponent(() => import("./reading-window"), "ReadingWindow");

export const useReadingOver = (): { open: (address: string) => void; reading: ReactNode } => {
  const [asked, setAsked] = useState<LegalPage | null>(null);
  return {
    open: (address) => {
      const page = legalPageAt(address);
      if (page) setAsked(page);
      else openInNewTab(address);
    },
    reading: asked && (
      <Suspense fallback={null}>
        <ReadingWindow opensAt={asked} onClose={() => setAsked(null)} />
      </Suspense>
    ),
  };
};
