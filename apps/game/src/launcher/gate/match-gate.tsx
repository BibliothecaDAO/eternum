import { useEffect, useLayoutEffect, useState } from "react";
import { create } from "zustand";

import { presentUncovered } from "@/three/presented-results";

import { PlacePage } from "../place-page";
import { leaveLand, walkIntoMatch } from "../standing";

type Crossing = "waiting" | "open" | "crossed";

const useCrossing = create<{ crossing: Crossing }>()(() => ({ crossing: "waiting" }));

export const openMatchGate = (): void =>
  useCrossing.setState(({ crossing }) => (crossing === "waiting" ? { crossing: "open" } : { crossing }));

export const MatchGate = () => {
  const [mounted, setMounted] = useState(false);
  const crossing = useCrossing((state) => state.crossing);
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
  return mounted && crossing !== "crossed" ? <PlacePage name="gate" /> : null;
};
