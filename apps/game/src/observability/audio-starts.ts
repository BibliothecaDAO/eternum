interface AudioStart {
  id: string;
  file: string;
  time: number;
}

/** The playtest opens an observation window by providing the list. Ordinary sessions keep no history. */
export const publishAudioStart = (id: string, file: string, time: number): void => {
  if (typeof window === "undefined") return;
  const page = window as typeof window & { __eternumAudioStarts?: AudioStart[] };
  page.__eternumAudioStarts?.push({ id, file, time });
};
