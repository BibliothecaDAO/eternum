import "@/ui/design-system/kit/app-sheet.css";

import type { ReactNode } from "react";

import { AppPageHead } from "@/ui/design-system/kit/app-elements";

import { paintingSources, type Painting } from "@/ui/design-system/kit/paintings";
import { useAppNotice } from "./app-notice";
import { WalletRecoveryNotice } from "../value/wallet-recovery-notice";
import { useDesktopKeys } from "./desktop-keys";
import { AppFooter } from "./footer";
import { useLayout } from "./layout";
import { Lockup } from "./lockup";
import { DesktopBar, TabBar, TopBarEnd, useIsPlace } from "./tabs";
import { AppChatDock } from "../chat/app-chat";
import { RewardWaitingBar } from "../value/season-reward-surfaces";

type PageFrameProps = {
  /**
   * The page's title: in a phone's top row, in the title row on desktop. A place's own page shows the lockup in a
   * phone's top row instead. No page has Back: the places are the way out (the owner's pick A, 2 November 2026).
   */
  title?: string;
  /** What the desktop's title row holds at its end: the page's state (Entry open, a clock), its secondary buttons. */
  aside?: ReactNode;
  /** One notice, directly above the foot row (phone) or in the top bar (desktop): it covers nothing and pushes nothing. */
  notice?: ReactNode;
  /** The foot row: the page's buttons (one primary) or its stepper. */
  foot?: ReactNode;
  /**
   * A page that is its own scroller (Chat): on a phone its body fills the band between the top and the tabs, with no
   * footer under it; on a desktop it stands as tall as the screen gives under the bar.
   */
  fill?: boolean;
  /**
   * The painting behind the desktop page: the age or mode the page is about; a page about the app stands on its
   * landscape. A stage stands on it on a phone too.
   */
  painting?: Painting;
  /**
   * The painting lit brighter: a stage, as the first visit, the doorway and Not found are drawn. A phone draws a stage's
   * painting behind it as a desktop does, so a screen that holds little (the doorway's steps) is never a black page.
   */
  stage?: boolean;
  scene?: boolean;
  children: ReactNode;
};

/**
 * The composer: the only code that places a page's parts. Each part sits in its band, tagged so a test can hold every
 * control to its place: the title or the lockup top left and nothing to tap there, one foot row,
 * notices directly above it on a phone and in the desktop's top bar (covering nothing, pushing nothing down), the tabs
 * at the phone's foot or in the desktop's top bar, with the desktop's key (Enter the step). On the desktop
 * the frame is the app sheet's (app-sheet.css): the page stands on its painting, graded, under the bar. Every page's
 * content starts at the top of its body: a painting is the ground behind it, never a space above it. Its root is the
 * shell's surface: everything under it, fixed layers and sheets included, draws the shell's palette and finish
 * (src/tokens.ts), never the HUD's.
 */
export const PageFrame = (props: PageFrameProps) => {
  const layout = useLayout();
  const framed = { ...props, notice: useAppNotice(props.notice) };
  return (
    <div data-surface="shell" data-layout={layout} className="bg-kit-ground font-body text-kit-cream">
      {layout === "phone" ? <PhoneFrame {...framed} /> : <DesktopFrame {...framed} />}
    </div>
  );
};

const PhoneFrame = ({
  title,
  notice,
  foot,
  fill = false,
  painting,
  stage = false,
  scene = false,
  children,
}: PageFrameProps) => {
  // A stage that is not one of the places is a step (the doorway, a landing, Not found): one screen, with nothing under
  // it to scroll to. The places and every other page end on the footer.
  const place = useIsPlace();
  const step = stage && !place;
  return (
    // The page ends where the on-screen keyboard begins (--keyboard), so what is typed and what it answers stay in sight.
    <div
      className={
        stage || scene
          ? "app-frame h-[calc(100dvh-var(--keyboard,0px))]"
          : "flex h-[calc(100dvh-var(--keyboard,0px))] flex-col"
      }
      data-stage={stage || undefined}
      data-scene={scene || undefined}
    >
      {stage && painting && (
        <img aria-hidden {...paintingSources(painting)} sizes="100vw" alt="" className="app-frame__painting" />
      )}
      <header
        data-band="top"
        className="flex min-h-12 shrink-0 items-center justify-between gap-2 px-gutter py-1.5 pt-[max(0.375rem,env(safe-area-inset-top))]"
      >
        <PhoneHead title={title} />
        <TopBarEnd />
      </header>
      <div className="shrink-0 px-gutter pb-2 empty:hidden">
        <WalletRecoveryNotice />
      </div>
      {/* The page fills the first screen at least, so the footer starts below it and no fold falls among its links. */}
      <div
        className={
          scene
            ? "flex min-h-0 flex-1 flex-col"
            : fill
              ? "flex min-h-0 flex-1 flex-col px-gutter pb-2"
              : "min-h-0 flex-1 overflow-y-auto px-gutter pb-4"
        }
      >
        <main data-band="body" className={fill || scene ? "min-h-0 flex-1" : "min-h-full"}>
          {children}
        </main>
        {!fill && !scene && !step && <AppFooter />}
      </div>
      {notice ? (
        <div data-band="notice" className="shrink-0 px-gutter pb-2">
          {notice}
        </div>
      ) : null}
      {foot ? (
        <div data-band="foot" className="shrink-0 border-t border-kit-line bg-kit-ground px-gutter pb-3 pt-2.5">
          {foot}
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
};

/** The app's own landscape: the ground of a desktop page that is about no one game. */
const APP_LANDSCAPE: Painting = "brooding-plains";

const DesktopFrame = ({
  title,
  aside,
  notice,
  foot,
  fill = false,
  painting = APP_LANDSCAPE,
  stage = false,
  scene = false,
  children,
}: PageFrameProps) => {
  useDesktopKeys();
  return (
    <div
      className={scene ? "app-frame h-dvh" : "app-frame min-h-dvh"}
      data-stage={stage || undefined}
      data-scene={scene || undefined}
    >
      {!scene && (
        <img aria-hidden {...paintingSources(painting)} sizes="100vw" alt="" className="app-frame__painting" />
      )}
      <DesktopBar notice={notice} />
      <div className={scene ? "flex min-h-0 flex-1 flex-col" : "app-frame__page"}>
        <div className={scene ? "px-10 py-3 empty:hidden" : "empty:hidden"}>
          <WalletRecoveryNotice />
        </div>
        {title && !scene ? (
          <div data-band="title">
            <AppPageHead title={title} aside={aside} />
          </div>
        ) : null}
        <main data-band="body" className={desktopBodyClass(fill, scene)}>
          {children}
        </main>
        {foot ? <div data-band="foot">{foot}</div> : null}
        {!scene && <AppFooter />}
      </div>
      <AppChatDock />
    </div>
  );
};

const desktopBodyClass = (fill: boolean, scene: boolean): string => {
  if (scene) return "min-h-0 flex-1";
  return fill ? "h-[min(48rem,calc(100dvh-18rem))] min-w-0" : "min-w-0";
};

/** The phone's top row: a place's lockup, or another page's title. */
const PhoneHead = ({ title }: { title?: string }) => {
  const place = useIsPlace();
  return place || !title ? (
    <Lockup />
  ) : (
    <h1 className="min-w-0 break-words text-app-heading leading-tight text-app-ink sm:text-app-title">{title}</h1>
  );
};
