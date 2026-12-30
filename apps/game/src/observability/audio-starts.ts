interface AudioStart {
  id: string;
  file: string;
  time: number;
}

export const publishAudioStart = (id: string, file: string, time: number): void => {
  if (typeof window === "undefined") return;
  const page = window as typeof window & { __eternumAudioStarts?: AudioStart[] };
  page.__eternumAudioStarts?.push({ id, file, time });
};
