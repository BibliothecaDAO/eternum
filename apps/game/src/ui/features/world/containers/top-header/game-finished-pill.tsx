import { Icon as SemanticIcon } from "@/ui/design-system/icon";
import { usePopoverStore } from "@/hooks/store/use-popover-store";
import { HudPill } from "@/ui/design-system/kit/hud-elements";
import { Popover } from "@/ui/design-system/molecules/popover";
import { words } from "@/ui/design-system/kit/words";
import { SeeResults } from "./see-results";

export const GAME_FINISHED_POPOVER_ID = "game-finished";

/**
 * The finished-game surface: a pill where the timer was, with the game's Results one popover away. The map stays
 * reachable — a finished game is still worth looking at — and the game stays booted for a return to it.
 */
export const GameFinishedPill = () => {
  const isOpen = usePopoverStore((state) => state.openId === GAME_FINISHED_POPOVER_ID);
  const togglePopover = usePopoverStore((state) => state.toggle);

  return (
    <Popover
      id={GAME_FINISHED_POPOVER_ID}
      ariaLabel={words.topBar.gameFinished}
      trigger={
        <HudPill
          aria-expanded={isOpen}
          onPress={() => togglePopover(GAME_FINISHED_POPOVER_ID)}
          className="game-finished-pill pointer-events-auto whitespace-nowrap"
        >
          {[
            <span key="finished" className="flex items-center gap-1.5">
              <SemanticIcon name="victory" className="h-3.5 w-3.5" aria-hidden="true" />
              {words.topBar.gameFinished}
            </span>,
          ]}
        </HudPill>
      }
    >
      <div className="flex flex-col gap-3">
        <span className="text-hud-title text-hud-ink">{words.topBar.gameEnded}</span>
        <SeeResults />
      </div>
    </Popover>
  );
};
