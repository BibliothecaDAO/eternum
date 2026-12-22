import { HudAspectName, HudNotice } from "@/ui/design-system/kit/hud-elements";
import { words } from "@/ui/design-system/kit/words";
import { formatClockTime } from "@bibliothecadao/types";
import { Fragment, useMemo, useRef, useState } from "react";

import { useConversation } from "../../hooks/use-conversation";
import { useRealtimeChatSelector } from "../../hooks/use-realtime-chat";
import type { DirectMessage } from "../../model/types";
import { computeDateSeparators, startsRun } from "../../model/message-grouping";
import { placeMetadata, placeOf } from "../../model/place";
import { replyMetadata, replyOf } from "../../model/reply";
import { PlaceChip } from "../shared/chat-map";
import { useMute } from "../../hooks/use-mute";
import { useChatPlayerAspect, useChatPlayerSeal } from "../shared/use-chat-map";
import { useStickToLatest } from "@/hooks/use-stick-to-latest";
import { JumpToLatest } from "../shared/jump-to-latest";
import { useLinkOpener } from "../shared/leaving-realms";
import { MessageComposer } from "../shared/message-composer";
import { useChatPeople } from "../../hooks/use-chat-people";
import { MessageRow } from "../shared/message-row";
import { MessageText } from "../shared/message-text";
import { useShowMessage } from "../shared/use-show-message";

/** A conversation names no one but its two players: no mention is read in it. */
const NO_NAMES: readonly string[] = [];

interface DirectMessagesPanelProps {
  threadId: string;
  className?: string;
}

const toDisplayTime = (message: DirectMessage) => {
  const created = message.createdAt instanceof Date ? message.createdAt : new Date(message.createdAt);
  if (created instanceof Date && !Number.isNaN(created.getTime())) {
    return formatClockTime(created.getTime() / 1000);
  }
  return "Now";
};

/**
 * One private conversation, opened from Messages or a player's name: the other player by name, the way back to
 * Messages, Mute, the messages and the field. A player who is offline is written to all the same: the server keeps the
 * message for them and tells their devices.
 */
export function DirectMessagesPanel({ threadId: resolvedThreadId, className }: DirectMessagesPanelProps) {
  const {
    thread,
    messages: dmMessages,
    self,
    other: recipientId,
    typing,
    olderCursor,
    sendMessage,
    loadHistory,
  } = useConversation(resolvedThreadId);

  const onlinePlayers = useRealtimeChatSelector((state) => state.onlinePlayers);
  const people = useChatPeople();
  const aspectOf = useChatPlayerAspect();
  const sealOf = useChatPlayerSeal();
  const nameOf = (playerId: string) => people.nameOf(playerId, onlinePlayers[playerId]?.displayName);
  const recipientLabel = recipientId ? nameOf(recipientId) : undefined;

  const links = useLinkOpener();
  const section = useRef<HTMLElement>(null);
  const quoted = useShowMessage(section);
  const [replying, setReplying] = useState<DirectMessage | null>(null);
  const isOwn = (playerId: string) => playerId === self;
  const labelOf = (playerId: string) => (isOwn(playerId) ? "You" : nameOf(playerId));

  const dateSeparators = useMemo(() => computeDateSeparators(dmMessages), [dmMessages]);

  const { scrollerRef, hasNewer, jumpToLatest } = useStickToLatest({
    oldest: dmMessages[0]?.id,
    newest: dmMessages.at(-1)?.id,
    onNearOldest: olderCursor ? () => void loadHistory(olderCursor) : undefined,
  });

  return (
    <section ref={section} className={`relative flex h-full min-h-0 flex-1 flex-col ${className ?? ""}`}>
      {thread && recipientId && (
        <header className="flex items-center gap-2 border-b border-hud-line px-2 py-1 text-hud-label">
          <HudAspectName aspect={aspectOf(recipientId)} className="min-w-0 flex-1 truncate text-hud-strong">
            {recipientLabel}
          </HudAspectName>
          <MuteButton playerId={recipientId} />
        </header>
      )}
      <div className="flex-1 min-h-0 px-3 pb-2">
        {thread && (
          <div className="relative flex h-full min-h-0 flex-col overflow-hidden">
            <div ref={scrollerRef} className="chat-message-scroller flex-1 min-h-0 overflow-y-auto pr-1">
              {thread.historyError && (
                <div className="mb-2">
                  <HudNotice
                    tone="bad"
                    line={thread.historyError}
                    retry={() => loadHistory(thread.lastFetchedCursor ?? undefined)}
                  />
                </div>
              )}
              {thread.isFetchingHistory && (
                <div className="flex justify-center py-2">
                  <span className="text-hud-label text-hud-cue">{words.chat.loadingOlder}</span>
                </div>
              )}

              <ul className="flex flex-col">
                {thread.messages.map((message, index) => {
                  const reply = replyOf(message.metadata);
                  const place = placeOf(message.metadata);
                  const previous = thread.messages[index - 1];
                  const run = startsRun(previous, {
                    senderId: message.senderId,
                    createdAt: message.createdAt,
                    replies: reply !== null,
                  });
                  return (
                    <Fragment key={message.id}>
                      {dateSeparators.has(index) && (
                        <li key={`sep-${index}`} className="flex items-center gap-2 py-2 px-4">
                          <div className="flex-1 border-t border-hud-line" />
                          <span className="text-hud-label text-hud-cue">{dateSeparators.get(index)}</span>
                          <div className="flex-1 border-t border-hud-line" />
                        </li>
                      )}
                      <MessageRow
                        id={message.id}
                        run={
                          run || dateSeparators.has(index)
                            ? {
                                name: labelOf(message.senderId),
                                aspect: aspectOf(message.senderId),
                                sealed: sealOf(message.senderId),
                                time: toDisplayTime(message),
                              }
                            : undefined
                        }
                        quote={
                          reply
                            ? {
                                name: labelOf(reply.playerId),
                                aspect: aspectOf(reply.playerId),
                                excerpt: reply.excerpt,
                                onShow: () => quoted.show(reply.id),
                              }
                            : undefined
                        }
                        lit={quoted.lit === message.id}
                        onReply={() => setReplying(message)}
                      >
                        {place?.name !== message.content.trim() && (
                          <MessageText content={message.content} names={NO_NAMES} me={null} onLink={links.open} />
                        )}
                        {place && (
                          <>
                            {" "}
                            <PlaceChip place={place} />
                          </>
                        )}
                      </MessageRow>
                    </Fragment>
                  );
                })}
                {thread.messages.length === 0 && !thread.isFetchingHistory && !thread.historyError && (
                  <li className="text-hud-body text-hud-cue">{words.chat.noMessages}</li>
                )}
              </ul>
            </div>
            {hasNewer && <JumpToLatest onJump={jumpToLatest} />}
            {typing > 0 && (
              <div className="px-4 py-1 text-hud-label text-hud-cue italic">
                {words.chat.typing(typing)}
                <span className="animate-pulse">...</span>
              </div>
            )}
          </div>
        )}
      </div>
      <MessageComposer
        onSend={async (value, place) => {
          if (!recipientId) return;
          const metadata = {
            ...(replying && replyMetadata({ id: replying.id, playerId: replying.senderId, content: replying.content })),
            ...(place && placeMetadata(place)),
          };
          await sendMessage(value, Object.keys(metadata).length > 0 ? metadata : undefined);
          setReplying(null);
        }}
        placeholder={`${words.chat.message} ${recipientLabel ?? ""}`.trim()}
        disabled={!recipientId}
        replying={
          replying
            ? {
                name: labelOf(replying.senderId),
                aspect: aspectOf(replying.senderId),
                excerpt: replying.content,
                onCancel: () => setReplying(null),
              }
            : undefined
        }
      />
      {links.asking}
    </section>
  );
}

/** The conversation's Mute, as the player's card presses it. */
const MuteButton = ({ playerId }: { playerId: string }) => {
  const { muted, toggle } = useMute(playerId);
  return (
    <button
      type="button"
      className="rounded border border-hud-line px-2 py-0.5 text-hud-accent hover:bg-hud-hover"
      onClick={() => void toggle()}
    >
      {muted ? words.chat.unmute : words.chat.mute}
    </button>
  );
};
