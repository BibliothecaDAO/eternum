import { useEffect, useLayoutEffect } from "react";

import { presentUncovered } from "@/three/presented-results";

import { leaveLand, pictureMatchInTheGate, standMeadowBehindTheGate, walkIntoMatch } from "../standing";
import {
  leaveTheGate,
  standAtTheGate,
  useCrossing,
  useCrossingOf,
  useGameAtTheGate,
  useIsHeldAtTheGate,
} from "./crossing";

export const useGateAsks = (asking: boolean): boolean => {
  useLayoutEffect(() => {
    let isAsked = asking;
    if (asking)
      void standMeadowBehindTheGate(() => isAsked).then(() => {
        if (isAsked) useCrossing.setState({ asking });
      });
    return () => {
      isAsked = false;
      useCrossing.setState({ asking: false });
    };
  }, [asking]);
  return useCrossing((state) => state.asking) && asking;
};

const GateOfGame = ({ game }: { game: string | null }) => {
  const crossing = useCrossingOf(game);
  const isHeld = useIsHeldAtTheGate();
  useLayoutEffect(() => {
    standAtTheGate(game);
    return () => leaveTheGate(game);
  }, [game]);
  useEffect(() => {
    if (crossing === "open") return pictureMatchInTheGate();
  }, [crossing]);
  useEffect(() => {
    if (crossing !== "open" || isHeld) return;
    let left = false;
    const cross = () => {
      if (!left) useCrossing.setState({ crossing: "crossed" });
    };
    walkIntoMatch().then(cross, cross);
    return () => {
      left = true;
    };
  }, [crossing, isHeld]);
  useLayoutEffect(() => {
    if (crossing !== "crossed") return;
    void leaveLand();
    presentUncovered("entered");
  }, [crossing]);
  return null;
};

export const MatchGate = () => {
  const game = useGameAtTheGate();
  return <GateOfGame key={game} game={game} />;
};
