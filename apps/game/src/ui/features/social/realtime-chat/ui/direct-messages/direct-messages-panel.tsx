import { HudAspectName, HudNotice } from "@/ui/design-system/kit/hud-elements";
import { CHAT_WORDS } from "@/ui/design-system/kit/words";
import { formatClockTime } from "@bibliothecadao/types";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";

import {
  useDirectMessageControls,
  useDirectThread,
  useRealtimeChatSelector,
  useRealtimeTypingIndicators,
} from "../../hooks/use-realtime-chat";
import { receiptDue } from "../../model/direct-unread";
import type { DirectMessage } from "../../model/types";
import { computeDateSeparators, startsRun } from "../../model/message-grouping";
import { placeMetadata, placeOf } from "../../model/place";
import { replyMetadata, replyOf } from "../../model/reply";
import { PlaceChip } from "../shared/chat-map";
import { useMute } from "../shared/player-card";
import { useChatPlayerAspect, useChatPlayerSeal } from "../shared/use-chat-map";
import { nextHistoryCursor } from "../../model/store";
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

/** A room or thread not read yet has no messages: the same empty list each render. */
const NO_MESSAGES: DirectMessage[] = [];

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
  const { thread } = useDirectThread(resolvedThreadId);
  const identity = useRealtimeChatSelector((state) => state.identity);
  const identityId = identity?.playerId ?? "";
  const typingIndicators = useRealtimeTypingIndicators();

  const selfAliases = useMemo(() => {
    const aliases: string[] = [];
    if (identityId) {
      aliases.push(identityId);
    }
    return aliases;
  }, [identityId]);

  const recipientId = useMemo(() => {
    if (!thread?.thread) return undefined;
    return (
      thread.thread.participants.find((participant: string) => !selfAliases.includes(participant)) ??
      thread.thread.participants[0]
    );
  }, [selfAliases, thread]);

  const onlinePlayers = useRealtimeChatSelector((state) => state.onlinePlayers);
  const people = useChatPeople();
  const aspectOf = useChatPlayerAspect();
  const sealOf = useChatPlayerSeal();
  const nameOf = (playerId: string) => people.nameOf(playerId, onlinePlayers[playerId]?.displayName);
  const recipientLabel = recipientId ? nameOf(recipientId) : undefined;

  const { sendMessage, loadHistory, markAsRead } = useDirectMessageControls(resolvedThreadId, recipientId);
  const links = useLinkOpener();
  const section = useRef<HTMLElement>(null);
  const quoted = useShowMessage(section);
  const [replying, setReplying] = useState<DirectMessage | null>(null);
  const isOwn = (playerId: string) => selfAliases.includes(playerId);
  const labelOf = (playerId: string) => (isOwn(playerId) ? "You" : nameOf(playerId));

  // Open, it is read whenever a receipt is due: on opening, as the other player's lines arrive or a page of history
  // brings them, and again on a new connection.
  const due = useRealtimeChatSelector((state) =>
    resolvedThreadId ? receiptDue(state, resolvedThreadId)?.id : undefined,
  );
  useEffect(() => {
    if (due) markAsRead();
  }, [markAsRead, due]);

  const typing = useMemo(() => {
    if (!resolvedThreadId) return [];
    return Object.values(typingIndicators).filter(
      (indicator) => indicator.threadId === resolvedThreadId && indicator.isTyping,
    );
  }, [resolvedThreadId, typingIndicators]);

  const dmMessages = thread?.messages ?? NO_MESSAGES;
  const dateSeparators = useMemo(() => computeDateSeparators(dmMessages), [dmMessages]);

  const olderCursor = nextHistoryCursor(thread);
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
                  <span className="text-hud-label text-hud-cue">Loading older messages...</span>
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
                  <li className="text-hud-body text-hud-cue">{CHAT_WORDS.noMessages}</li>
                )}
              </ul>
            </div>
            {hasNewer && <JumpToLatest onJump={jumpToLatest} />}
            {typing.length > 0 && (
              <div className="px-4 py-1 text-hud-label text-hud-cue italic">
                {typing.length === 1 ? "Someone is" : `${typing.length} people are`} typing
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
        placeholder={`${CHAT_WORDS.message} ${recipientLabel ?? ""}`.trim()}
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
      {muted ? CHAT_WORDS.unmute : CHAT_WORDS.mute}
    </button>
  );
};
