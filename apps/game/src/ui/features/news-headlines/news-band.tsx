import { useEffect } from "react";

import { useConnectionStore } from "@/hooks/store/use-connection-store";
import { useNoticeBandStore } from "@/hooks/store/use-notice-band-store";
import { useGameView } from "@/hooks/use-game-view";
import { playerAspectOf, usePlayerAspects } from "@/hooks/use-player-aspect";
import { usePlayerNames } from "@/hooks/use-player-profile";
import { useAlertsAttention } from "@/pwa/alerts-attention";
import { recoverGameSyncSession } from "@/sync/active-game-client";
import type { HudMode } from "@/tokens";
import { words } from "@/ui/design-system/kit/words";
import { useNoticeNews } from "@/ui/features/event-feed/quick-feed";
import { pageNavigation } from "@/utils/page-navigation";

import { type Headline, HEADLINE_DISPLAY_MS, type ThemedHeadlineType } from "./headline-types";
import { type LostConnection, type News, newsBandScreen } from "./news-band-screen";

const HEADLINE_THEME_MAP: Record<ThemedHeadlineType, Pick<News, "icon" | "tone">> = {
  "realm-fall": { icon: "realm", tone: "bad" },
  "hyper-capture": { icon: "crown" },
  elimination: { icon: "skull", tone: "bad" },
  "game-start": { icon: "crown", tone: "good" },
  "five-min-warning": { icon: "hourglass", tone: "warn" },
  "t3-building": { icon: "defend" },
};

export const NewsBand = ({ headline, mode }: { headline: Headline | null; mode: HudMode }) => {
  const connection = useLostConnection();
  const retryAlerts = useAlertsAttention(({ retry }) => retry);
  const notice = useNoticeNews();
  const names = usePlayerNames();
  const aspects = usePlayerAspects();
  const news = [headline && headlineNews(headline), mode === "frontier" && notice].filter((each) => !!each);
  useGameView("notice", mode, (look, { width }) => {
    const { node, top, foot } = newsBandScreen(
      { connection, retryAlerts, news, nameOf: names.reading, aspectOf: (player) => playerAspectOf(aspects, player) },
      look,
      width,
    );
    publishFoot(foot, top);
    return node;
  });
  useEffect(() => {
    return () => publishFoot(0, 0);
  }, []);
  return null;
};

const headlineNews = (headline: Headline): News => ({
  id: headline.id,
  title: headline.title,
  line: headline.description,
  lastsMs: HEADLINE_DISPLAY_MS,
  ...("look" in headline
    ? headline.look
    : { ...HEADLINE_THEME_MAP[headline.icon], eyebrow: words.headlineEyebrows[headline.icon] }),
});

const useLostConnection = (): LostConnection | null => {
  const status = useConnectionStore((state) => state.globalStatus);
  if (status === "connected") return null;
  if (status === "outdated") return { state: "outdated", act: () => pageNavigation.reload("new-version") };
  return {
    state: status === "reconnecting" ? "reconnecting" : "lost",
    act: () => void recoverGameSyncSession(),
  };
};

const BLITZ_TOP_BAR_ROOM = "--hud-notice-band";

const publishFoot = (foot: number, top: number): void => {
  if (useNoticeBandStore.getState().foot === foot) return;
  useNoticeBandStore.setState({ foot });
  const root = document.documentElement.style;
  if (foot > 0) root.setProperty(BLITZ_TOP_BAR_ROOM, `${foot - top}px`);
  else root.removeProperty(BLITZ_TOP_BAR_ROOM);
};
