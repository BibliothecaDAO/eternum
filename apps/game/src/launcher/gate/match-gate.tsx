import { useEffect, useLayoutEffect, useState } from "react";
import { create } from "zustand";

import { presentUncovered } from "@/three/presented-results";

import { PlacePage } from "../place-page";
import { leaveLand, standMeadowBehindTheGate, walkIntoMatch } from "../standing";

type Crossing = "waiting" | "open" | "crossed";

const useCrossing = create<{ crossing: Crossing; asking: boolean }>()(() => ({ crossing: "waiting", asking: false }));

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

export const openMatchGate = (): void =>
  useCrossing.setState(({ crossing }) => (crossing === "waiting" ? { crossing: "open" } : { crossing }));

export const MatchGate = () => {
  const [mounted, setMounted] = useState(false);
  const crossing = useCrossing((state) => state.crossing);
  const asking = useCrossing((state) => state.asking);
  useLayoutEffect(() => {
    useCrossing.setState({ crossing: "waiting" });
    setMounted(true);
  }, []);
  useEffect(() => {
    if (!mounted || crossing !== "open") return;
    let left = false;
    const cross = () => {
      if (!left) useCrossing.setState({ crossing: "crossed" });
    };
    walkIntoMatch().then(cross, cross);
    return () => {
      left = true;
    };
  }, [mounted, crossing]);
  useLayoutEffect(() => {
    if (!mounted || crossing !== "crossed") return;
    void leaveLand();
    presentUncovered("entered");
  }, [mounted, crossing]);
  return mounted && !asking && crossing !== "crossed" ? <PlacePage name="gate" /> : null;
};
