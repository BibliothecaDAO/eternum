import { useState } from "react";
import { useNavigate } from "react-router-dom";

import { LEGAL_TEXTS } from "@/shell/legal";
import { type LegalPage, legalPageAt } from "@/shell/legal-pages";
import { text } from "@/three/ui/ui-node";
import { windowKit } from "@/three/game-ui/window-kit";
import { words } from "@/ui/design-system/kit/words";

import { useIsMatchInFront } from "../use-place-view";
import { openInNewTab } from "./link-lines";
import { readingLines } from "./reading-lines";
import { smallWindow } from "./small-window";
import { windowAt } from "./window-address";
import { useSmallWindow } from "./window-slot";

const COMPUTER_WIDTH = 720;

const FOOTER_PAGES = ["terms", "privacy", "credits"] as const satisfies readonly LegalPage[];

export const ReadingWindow = ({ opensAt, onClose }: { opensAt: LegalPage; onClose: () => void }) => {
  const [page, setPage] = useState(opensAt);
  const [readBefore, setReadBefore] = useState<readonly LegalPage[]>([]);
  const read = (next: LegalPage) => {
    setReadBefore([...readBefore, page]);
    setPage(next);
  };
  const stepBack = () => {
    const last = readBefore.at(-1);
    if (last === undefined) return onClose();
    setReadBefore(readBefore.slice(0, -1));
    setPage(last);
  };
  return <OpenPage key={page} page={page} turn={setPage} read={read} close={stepBack} />;
};

interface Reading {
  page: LegalPage;
  turn: (page: LegalPage) => void;
  read: (page: LegalPage) => void;
  close: () => void;
}

const OpenPage = ({ page, turn, read, close }: Reading) => {
  const { title, updated, sections } = LEGAL_TEXTS[page];
  const follow = useFollow(read);
  useSmallWindow(
    smallWindow({
      title,
      close,
      computerWidth: COMPUTER_WIDTH,
      reading: true,
      over: (phone) => FOOTER_PAGES.some((each) => each === page) && [footerTabs(page, turn, phone)],
      body: (_width, _height, phone) => [
        text(
          `${phone ? `${title} · ` : ""}${words.news.updated} ${updated}`,
          windowKit().look.type.label,
          windowKit().look.tone.muted,
        ),
        ...readingLines(sections, follow),
      ],
    }),
  );
  return null;
};

const footerTabs = (page: LegalPage, turn: (page: LegalPage) => void, phone: boolean) =>
  windowKit().tabs<LegalPage>({
    phone,
    label: words.footer.legal,
    choices: FOOTER_PAGES.map((key) => ({ key, label: words.footer.short[key] })),
    chosen: page,
    choose: turn,
  });

const useFollow = (read: (page: LegalPage) => void) => {
  const navigate = useNavigate();
  const isInMatch = useIsMatchInFront();
  return (address: string) => {
    const page = legalPageAt(address);
    if (page) return read(page);
    if (!isInMatch && windowAt(new URL(address, window.location.origin))) return navigate(address);
    openInNewTab(address);
  };
};
