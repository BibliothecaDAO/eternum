import { useState } from "react";

type CopyState<Key extends string> = { key: Key; state: "copied" | "failed" };

export const useCopy = <Key extends string>() => {
  const [last, setLast] = useState<CopyState<Key> | null>(null);
  const copy = (key: Key, text: string) => {
    const clipboard = typeof navigator === "undefined" ? undefined : navigator.clipboard;
    if (!clipboard?.writeText) {
      setLast({ key, state: "failed" });
      return;
    }
    void clipboard.writeText(text).then(
      () => setLast({ key, state: "copied" }),
      () => setLast({ key, state: "failed" }),
    );
  };
  return {
    copy,
    copied: (key: Key) => last?.key === key && last.state === "copied",
    failed: last?.state === "failed",
  };
};
