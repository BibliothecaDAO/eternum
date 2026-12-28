import { useEffect } from "react";
import { create } from "zustand";

export type PhoneFoot = "bar" | "armiesOpen" | "armyPicked";

const useFootStore = create<{ foot: PhoneFoot }>(() => ({ foot: "bar" }));

export const usePhoneFoot = (): PhoneFoot => useFootStore((state) => state.foot);

export const useTellPhoneFoot = (foot: PhoneFoot): void =>
  useEffect(() => {
    useFootStore.setState({ foot });
    return () => useFootStore.setState({ foot: "bar" });
  }, [foot]);
