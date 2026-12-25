import { useEffect, useMemo } from "react";
import { create } from "zustand";

interface OpenFrame {
  readonly label: string;
  readonly opening: number;
  readonly says: string | undefined;
  readonly isBesideTheMap: boolean;
}

const useOpenFrameStore = create<{ frames: readonly OpenFrame[] }>(() => ({ frames: [] }));
let openings = 0;
const byOpening = (left: OpenFrame, right: OpenFrame): number => left.opening - right.opening;

export const useOpenFrames = (): readonly OpenFrame[] => useOpenFrameStore((state) => state.frames);

export const useIsSheetOpen = (): boolean => useOpenFrames().some(({ isBesideTheMap }) => !isBesideTheMap);

export const useMarkFrameOpen = (label: string, says?: string, isBesideTheMap = false): void => {
  const opening = useMemo(() => ({ label, number: ++openings }), [label]).number;
  useEffect(() => {
    const frame = { label, opening, says, isBesideTheMap };
    useOpenFrameStore.setState((state) => ({ frames: [...state.frames, frame].toSorted(byOpening) }));
    return () => useOpenFrameStore.setState((state) => ({ frames: state.frames.filter((open) => open !== frame) }));
  }, [label, opening, says, isBesideTheMap]);
};
