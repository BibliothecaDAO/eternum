import { useEffect, useState } from "react";

const ENTRY_STALL_MS = 60_000;

export const useEntryStalled = (progress: string): boolean => {
  const [stalledAt, setStalledAt] = useState<string | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => setStalledAt(progress), ENTRY_STALL_MS);
    return () => clearTimeout(timer);
  }, [progress]);
  return stalledAt === progress;
};
