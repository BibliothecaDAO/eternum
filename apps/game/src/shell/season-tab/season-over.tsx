import { useNowSeconds } from "@/hooks/helpers/use-block-timestamp";
import { useNativeSelection } from "@/hooks/helpers/use-native-facts";
import { isSeasonEnding, useSeasonEndingStore } from "@/hooks/store/use-season-ending-store";
import { getActiveGame } from "@/runtime/world";
import { isGameOver } from "@/runtime/world/directory";
import { AppButton, AppIconButton } from "@/ui/design-system/kit/app-elements";
import { words } from "@/ui/design-system/kit/words";
import { useFrontierBoard, useSeasonViewer } from "@/ui/features/frontier/board/season-board";
import { configManager } from "@bibliothecadao/eternum";
import type { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { useEffect, type ComponentProps, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";

import { useLayout } from "../frame/layout";
import { isAspectSeason, type AspectSeasonGame } from "../herald";
import { gameKey } from "../play/play-board";
import { markResultsSeen } from "../play/seen-results";
import { useFinishedGame } from "./finished-game";
import { useRaceHome } from "./race-home";
import { SeasonEnding } from "./season-ending";
import { SeasonRaceRecap } from "./season-race-recap";
import { SeasonRecap } from "./season-recap";

/** The ended game's native race board, or its format's recap, over the HUD. */
export const SeasonOver = ({ withdraw, unread }: { withdraw?: ReactNode; unread?: ReactNode }) => {
  const raced = useNativeSelection(ENDED_GAME_MODELS, readRaced);
  useNowSeconds();
  const ending = useSeasonEndingStore();
  if (!configManager.isGameOver()) return null;
  const winner = configManager.raceWinner();
  const mapPlaysTheEnd = winner !== null && ending.gameId === configManager.getActiveGameId();
  if (mapPlaysTheEnd && ending.phase === "playing") return null;
  if (mapPlaysTheEnd && isSeasonEnding(ending.phase))
    return (
      <SeasonEnding winner={winner} mistLifted={ending.phase === "mistBreaks"}>
        {raced && <ReadCardsAhead />}
      </SeasonEnding>
    );
  return raced ? <EndedRace withdraw={withdraw} unread={unread} /> : <EndedSeason withdraw={withdraw} />;
};

const ENDED_GAME_MODELS = ["RaceRules", "GameRegistry", "RaceResult"] as const;

const readRaced = (store: NativeFactStore): boolean =>
  Boolean(store.get("RaceRules", { game_id: configManager.getActiveGameId() }));

const useEndedRace = (): AspectSeasonGame | null => {
  const found = useFinishedGame(activeGameRef());
  return isAspectSeason(found) && isGameOver(found) ? found : null;
};

const ReadCardsAhead = () => {
  const game = useEndedRace();
  return game && <ReadRaceHome game={game} />;
};

const ReadRaceHome = ({ game }: { game: AspectSeasonGame }) => {
  useRaceHome(game);
  return null;
};

const EndedRace = ({ withdraw, unread }: { withdraw?: ReactNode; unread?: ReactNode }) => {
  const navigate = useNavigate();
  const game = useEndedRace();
  const shown = game && gameKey(game);
  useEffect(() => {
    if (shown) markResultsSeen(shown);
  }, [shown]);
  if (!game) return unread;
  return (
    <SeasonRaceRecap cover game={game} withdraw={withdraw} actions={() => <ExitStep onExit={() => navigate("/")} />} />
  );
};

const EndedSeason = ({ withdraw }: { withdraw?: ReactNode }) => {
  const navigate = useNavigate();
  const board = useFrontierBoard((board) => board).data;
  const gameRef = activeGameRef();
  const game = useFinishedGame(gameRef);
  const viewer = useSeasonViewer();
  return (
    <SeasonOverRecap
      gameRef={gameRef}
      game={game}
      board={board}
      viewer={viewer}
      ending="lifted"
      withdraw={withdraw}
      onExit={() => navigate("/")}
    />
  );
};

/**
 * The recap over the HUD, from its facts: Exit before its sharing, in one row; a phone draws Exit as its icon, so the
 * row fits its width. The season's board is in the recap's cards and on Results, so the cover offers no second way.
 */
export const SeasonOverRecap = ({
  onExit,
  ...recap
}: Omit<ComponentProps<typeof SeasonRecap>, "actions" | "cover"> & { onExit: () => void }) => (
  <SeasonRecap cover {...recap} actions={<ExitStep onExit={onExit} />} />
);

const ExitStep = ({ onExit }: { onExit: () => void }) =>
  useLayout() === "phone" ? (
    <AppIconButton kind="secondary" icon="exit" label={words.exit} onClick={onExit} />
  ) : (
    <AppButton kind="secondary" icon="exit" onClick={onExit}>
      {words.exit}
    </AppButton>
  );

const activeGameRef = () => ({ chainId: getActiveGame()!.chainId, gameId: configManager.getActiveGameId() });
