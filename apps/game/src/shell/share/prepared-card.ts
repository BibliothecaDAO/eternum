import { useEffect, useLayoutEffect, useRef, useState } from "react";

export const usePreparedCard = <Image>(drawnFrom: string, ready: boolean, make: () => Promise<Image>) => {
  const makeImage = useRef(make);
  useLayoutEffect(() => {
    makeImage.current = make;
  });
  const [made, setMade] = useState<{ drawnFrom: string; image?: Image } | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!ready) return;
    let current = true;
    makeImage.current().then(
      (image) => current && setMade({ drawnFrom, image }),
      () => current && setMade({ drawnFrom }),
    );
    return () => {
      current = false;
    };
  }, [drawnFrom, ready, attempt]);
  const makeAgain = () => {
    setMade(null);
    setAttempt((last) => last + 1);
  };
  const now = ready && made?.drawnFrom === drawnFrom ? made : null;
  return { image: now?.image, failed: now !== null && now.image === undefined, makeAgain };
};
