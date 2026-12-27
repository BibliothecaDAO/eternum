import { useState } from "react";

const LINES_A_SCREEN = 12;

interface Sent {
  id: string;
  createdAt: string | Date;
}

const sentTime = ({ createdAt }: Sent): number => new Date(createdAt).getTime();

export const useNewestLines = (
  messages: readonly Sent[],
  loadOlder: (() => void) | undefined,
  showLine: (id: string) => void,
) => {
  const [since, setSince] = useState<number | null>(null);
  const reached = since === null ? -1 : messages.findIndex((message) => sentTime(message) >= since);
  const newest = Math.max(0, messages.length - LINES_A_SCREEN);
  const first = reached < 0 ? newest : Math.min(reached, newest);
  const drawFrom = (index: number) => setSince(sentTime(messages[Math.max(0, index)]!));
  return {
    first,
    nearOldest: first > 0 ? () => drawFrom(first - LINES_A_SCREEN) : loadOlder,
    showQuoted: (id: string) => {
      const index = messages.findIndex((message) => message.id === id);
      if (index >= 0 && index < first) drawFrom(index);
      showLine(id);
    },
  };
};
