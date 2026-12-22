import "@/ui/design-system/kit/app-sheet.css";

import type { ReactNode } from "react";

import { AppPageHead } from "@/ui/design-system/kit/app-elements";

import { paintingSources, type Painting } from "@/ui/design-system/kit/paintings";
import { useAppNotice } from "./app-notice";
import { useDesktopKeys } from "./desktop-keys";
import { AppFooter } from "./footer";
import { useLayout } from "./layout";
import { DesktopBar, TabBar, TopBarEnd } from "./tabs";
import { RewardWaitingBar } from "../value/season-reward-surfaces";

type PageFrameProps = { title: string; children: ReactNode };

export const PageFrame = (props: PageFrameProps) => {
  const layout = useLayout();
  const framed = { ...props, notice: useAppNotice() };
  return (
    <div data-surface="shell" data-layout={layout} className="bg-kit-ground font-body text-kit-cream">
      {layout === "phone" ? <PhoneFrame {...framed} /> : <DesktopFrame {...framed} />}
    </div>
  );
};

type FramedPage = PageFrameProps & { notice: ReactNode };

const PhoneFrame = ({ title, notice, children }: FramedPage) => (
  <div className="flex h-[calc(100dvh-var(--keyboard,0px))] flex-col">
    <header
      data-band="top"
      className="flex min-h-12 shrink-0 items-center justify-between gap-2 px-gutter py-1.5 pt-[max(0.375rem,env(safe-area-inset-top))]"
    >
      <h1 className="min-w-0 break-words text-app-heading leading-tight text-app-ink sm:text-app-title">{title}</h1>
      <TopBarEnd />
    </header>
    <div className="min-h-0 flex-1 overflow-y-auto px-gutter pb-4">
      <main data-band="body" className="min-h-full">
        {children}
      </main>
      <AppFooter />
    </div>
    {notice ? (
      <div data-band="notice" className="shrink-0 px-gutter pb-2">
        {notice}
      </div>
    ) : null}
    <div className="shrink-0 px-gutter pb-2 empty:hidden">
      <RewardWaitingBar />
    </div>
    <div data-band="tabs" data-keyboard-hides className="shrink-0">
      <TabBar />
    </div>
  </div>
);

const APP_LANDSCAPE: Painting = "brooding-plains";

const DesktopFrame = ({ title, notice, children }: FramedPage) => {
  useDesktopKeys();
  return (
    <div className="app-frame min-h-dvh">
      <img aria-hidden {...paintingSources(APP_LANDSCAPE)} sizes="100vw" alt="" className="app-frame__painting" />
      <DesktopBar notice={notice} />
      <div className="app-frame__page">
        <div data-band="title">
          <AppPageHead title={title} />
        </div>
        <main data-band="body" className="min-w-0">
          {children}
        </main>
        <AppFooter />
      </div>
    </div>
  );
};
