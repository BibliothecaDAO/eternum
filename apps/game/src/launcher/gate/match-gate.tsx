import { useEffect, useLayoutEffect, useState } from "react";

import { presentUncovered } from "@/three/presented-results";

import { PlacePage } from "../place-page";
import { leaveLand, pictureMatchInTheGate, standMeadowBehindTheGate, walkIntoMatch } from "../standing";
import { standAtTheGate, useCrossing, useGameAtTheGate, useIsHeldAtTheGate } from "./crossing";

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
  const [mounted, setMounted] = useState(false);
  const crossing = useCrossing((state) => state.crossing);
  const asking = useCrossing((state) => state.asking);
  const isHeld = useIsHeldAtTheGate();
  useLayoutEffect(() => {
    standAtTheGate(game);
    setMounted(true);
  }, [game]);
  useEffect(() => {
    if (mounted && crossing === "open") return pictureMatchInTheGate();
  }, [mounted, crossing]);
  useEffect(() => {
    if (!mounted || crossing !== "open" || isHeld) return;
    let left = false;
    const cross = () => {
      if (!left) useCrossing.setState({ crossing: "crossed" });
    };
    walkIntoMatch().then(cross, cross);
    return () => {
      left = true;
    };
  }, [mounted, crossing, isHeld]);
  useLayoutEffect(() => {
    if (!mounted || crossing !== "crossed") return;
    void leaveLand();
    presentUncovered("entered");
  }, [mounted, crossing]);
  return mounted && !asking && crossing !== "crossed" ? <PlacePage name="gate" /> : null;
};

export const MatchGate = () => {
  const game = useGameAtTheGate();
  return <GateOfGame key={game} game={game} />;
};
