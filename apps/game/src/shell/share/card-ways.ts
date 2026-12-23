import { useState } from "react";

import { words } from "@/ui/design-system/kit/words";
import { canCopyCard, copyCardImage, saveFile } from "@/utils/card-image";
import { openXPost } from "@/utils/x-post";

import type { useShareLink } from "./own-shares";

interface SentCard {
  image: File | undefined;
  line: string;
  link: ReturnType<typeof useShareLink>;
  onSend: () => void;
}

export interface CardWays {
  take: () => void;
  taken: boolean;
  post: () => void;
  share: () => void;
  failed: string | null;
}

export const useCardWays = ({ image, line, link, onSend }: SentCard): CardWays => {
  const [takenImage, setTakenImage] = useState<File | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  const take = async (card: File) => {
    setFailed(null);
    try {
      if (canCopyCard()) await copyCardImage(card);
      else saveFile(card);
      setTakenImage(card);
    } catch {
      setFailed(words.share.failed);
    }
  };

  const post = () => {
    openXPost(line, link.url("x"));
    onSend();
    link.posted();
  };

  const share = async (card: File) => {
    setFailed(null);
    onSend();
    try {
      await navigator.share({ files: [card], text: line, url: link.url("system") });
      link.posted();
    } catch (error) {
      if (!isClosedByThePlayer(error)) setFailed(words.share.shareFailed);
    }
  };

  return {
    take: () => image && void take(image),
    taken: image !== undefined && takenImage === image,
    post,
    share: () => image && void share(image),
    failed,
  };
};

const isClosedByThePlayer = (error: unknown): boolean => (error as { name?: string }).name === "AbortError";
