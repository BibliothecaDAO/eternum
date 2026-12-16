import { useEffect } from "react";
import { useNavigate } from "react-router-dom";

import { buildEntryHref } from "@/play/navigation/play-route";

import { type BlitzQueue, useBlitzQueue, useBlitzQueueAction } from "./blitz-queue";
import { BlitzMatchFound, BlitzNoMatch, BlitzQueueCard, BlitzWaiting } from "./blitz-queue-views";

export const BlitzPlay = () => {
  const queue = useBlitzQueue();
  const action = useBlitzQueueAction();
  if (!queue.data) return null;
  return (
    <>
      <BlitzQueueCard queue={queue.data} onPlay={() => action.mutate("join")} />
      <BlitzQueueStep queue={queue.data} onLeave={() => action.mutate("leave")} />
    </>
  );
};

const BlitzQueueStep = ({ queue, onLeave }: { queue: BlitzQueue; onLeave: () => void }) => {
  if (queue.match) return <EnterMatch match={queue.match} />;
  if (queue.place?.noMatch) return <BlitzNoMatch onClose={onLeave} />;
  if (queue.place) return <BlitzWaiting place={queue.place} onLeave={onLeave} />;
  return null;
};

const EnterMatch = ({ match }: { match: NonNullable<BlitzQueue["match"]> }) => {
  const navigate = useNavigate();
  useEffect(() => {
    if (match.gameId !== null) navigate(buildEntryHref({ chainId: match.chainId, gameId: match.gameId }));
  }, [match.chainId, match.gameId, navigate]);
  return <BlitzMatchFound />;
};
