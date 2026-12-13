import { formatClockTime, formatDuration } from "@bibliothecadao/types";
import { HudNotice } from "@/ui/design-system/kit/hud-elements";
import { words } from "@/ui/design-system/kit/words";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";

import {
  useRealtimeChatActions,
  useRealtimeChatSelector,
  useRealtimeWorldZone,
  useWorldChatControls,
} from "../../hooks/use-realtime-chat";
import type { WorldChatMessage } from "../../model/types";
import { computeDateSeparators, startsRun } from "../../model/message-grouping";
import { placeMetadata, placeOf } from "../../model/place";
import { replyMetadata, replyOf } from "../../model/reply";
import { PlaceChip } from "../shared/chat-map";
import { PlayerCard } from "../shared/player-card";
import { useChatPlayerAspect, useChatPlayerSeal } from "../shared/use-chat-map";
import { nextHistoryCursor } from "../../model/store";
import { useStickToLatest } from "@/hooks/use-stick-to-latest";
import { JumpToLatest } from "../shared/jump-to-latest";
import { useChatMentions } from "../../hooks/use-chat-mentions";
import { useTimeoutLeft } from "../../hooks/use-timeout-left";
import { mentions, messageParts } from "../../model/mentions";
import { useLinkOpener } from "../shared/leaving-realms";
import { MessageComposer } from "../shared/message-composer";
import { useChatPeople } from "../../hooks/use-chat-people";
import { MessageRow } from "../shared/message-row";
import { MessageText } from "../shared/message-text";
import { useShowMessage } from "../shared/use-show-message";

interface WorldChatPanelProps {
  zoneId?: string;
  /** The room's name, as its tab and its field say it. */
  name: string;
  className?: string;
}

/** A room or thread not read yet has no messages: the same empty list each render. */
const NO_MESSAGES: WorldChatMessage[] = [];

const formatWorldMessageTime = (message: WorldChatMessage) => {
  const created = message.createdAt instanceof Date ? message.createdAt : new Date(message.createdAt);
  if (created instanceof Date && !Number.isNaN(created.getTime())) {
    return formatClockTime(created.getTime() / 1000);
  }
  return "Now";
};

/**
 * A room: its messages, each sender's run under their name, replies quoting what they answer, and the field. A name
 * pressed opens the conversation with that player in Messages: private messages are never written in a room.
 */
/** Why a room did not take the player's last message. */
const REFUSALS = { "rate-limited": words.chat.rateLimited, refused: words.chat.refused } as const;

export function WorldChatPanel({ zoneId, name, className }: WorldChatPanelProps) {
  // Select value directly to prevent infinite re-renders
  const fallbackZoneId = useRealtimeChatSelector((state) => state.activeZoneId ?? Object.keys(state.worldZones)[0]);
  const resolvedZoneId = zoneId ?? fallbackZoneId;
  const hasChannelAccess = useRealtimeChatSelector((state) =>
    resolvedZoneId ? state.joinedZoneIds.includes(resolvedZoneId) : false,
  );
  // A dropped room or inbox comes back by itself: the panel says so instead of that chat is unavailable.
  const reconnecting = useRealtimeChatSelector((state) => state.connectionStatus === "reconnecting");
  const actions = useRealtimeChatActions();
  const { zone, isActive } = useRealtimeWorldZone(resolvedZoneId);
  const { sendMessage, loadHistory, markAsRead } = useWorldChatControls(resolvedZoneId);
  const messages = zone?.messages ?? NO_MESSAGES;
  // A sender's name is read as the list draws, and the list draws again when one lands.
  const people = useChatPeople();
  const aspectOf = useChatPlayerAspect();
  const sealOf = useChatPlayerSeal();
  const mentionable = useChatMentions(resolvedZoneId);
  const links = useLinkOpener();
  const section = useRef<HTMLElement>(null);
  const quoted = useShowMessage(section);
  const [answered, setReplying] = useState<WorldChatMessage | null>(null);
  const isAnsweredRemoved = useRealtimeChatSelector((state) => state.removedMessageIds.includes(answered?.id ?? ""));
  const replying = isAnsweredRemoved ? null : answered;
  const timeoutLeft = useTimeoutLeft();
  // A player's card, opened under the message whose name was pressed; one at a time.
  const [card, setCard] = useState<string | null>(null);
  const self = useRealtimeChatSelector((state) => state.identity?.playerId);
  // Null until the server's list of who is muted is read: the room waits for it, its messages held, never shown as if
  // nobody were muted.
  const muted = useRealtimeChatSelector((state) => state.blockList?.blocked ?? null);
  // A room the player only reads (a Blitz lobby's, unregistered) shows who writes there instead of the field.
  const readOnly = useRealtimeChatSelector((state) => state.readOnlyZoneIds.includes(resolvedZoneId ?? ""));
  const refusal = useRealtimeChatSelector((state) => state.roomRefusals[resolvedZoneId ?? ""]);

  useEffect(() => {
    if (resolvedZoneId && hasChannelAccess) {
      actions.joinZone(resolvedZoneId);
      actions.setActiveZone(resolvedZoneId);
    }
  }, [actions, resolvedZoneId, hasChannelAccess]);

  useEffect(() => {
    if (isActive && resolvedZoneId) {
      markAsRead();
    }
  }, [isActive, markAsRead, resolvedZoneId]);

  const olderCursor = nextHistoryCursor(zone);
  const { scrollerRef, hasNewer, jumpToLatest } = useStickToLatest({
    oldest: messages[0]?.id,
    newest: messages.at(-1)?.id,
    onNearOldest: olderCursor ? () => void loadHistory(olderCursor) : undefined,
  });

  const dateSeparators = useMemo(() => computeDateSeparators(messages), [messages]);
  const byId = useMemo(() => new Map(messages.map((message) => [message.id, message])), [messages]);

  return (
    <section ref={section} className={`relative flex h-full min-h-0 flex-1 flex-col ${className ?? ""}`}>
      <div className="flex-1 min-h-0 px-3 pb-2">
        {!hasChannelAccess && (
          <p className="text-hud-body text-hud-cue">
            {reconnecting ? words.offlineBanner.reconnecting : words.chat.unavailableLine}
          </p>
        )}
        {hasChannelAccess && zone && muted === null && (
          <p className="text-hud-body text-hud-cue">{words.chat.loading}</p>
        )}
        {hasChannelAccess && zone && muted !== null && (
          <div className="relative flex h-full min-h-0 flex-col overflow-hidden">
            <div ref={scrollerRef} className="chat-message-scroller flex flex-1 min-h-0 flex-col overflow-y-auto pr-1">
              {zone.historyError && (
                <div className="mb-2">
                  <HudNotice
                    tone="bad"
                    line={zone.historyError}
                    retry={() => loadHistory(zone.lastFetchedCursor ?? undefined)}
                  />
                </div>
              )}
              {zone.isFetchingHistory && (
                <div className="flex justify-center py-2">
                  <span className="text-hud-label text-hud-cue">{words.chat.loadingOlder}</span>
                </div>
              )}

              {/* Anchored to the input: a short history sits at the bottom, next to where the reply goes. */}
              <ul className="mt-auto flex flex-col">
                {messages.map((message, index) => {
                  const senderId = message.sender.playerId;
                  const senderName = people.nameOf(senderId, message.sender.displayName);
                  const reply = replyOf(message.metadata);
                  const place = placeOf(message.metadata);
                  const previous = messages[index - 1];
                  const run = startsRun(
                    previous && { senderId: previous.sender.playerId, createdAt: previous.createdAt },
                    { senderId, createdAt: message.createdAt, replies: reply !== null },
                  );
                  const head = run || dateSeparators.has(index);
                  // A muted player's run reads as their name and "muted", once; its card offers Unmute.
                  const isMuted = muted.includes(senderId);
                  if (isMuted && !head) return null;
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
                          head
                            ? {
                                name: senderName,
                                aspect: aspectOf(senderId),
                                sealed: sealOf(senderId),
                                time: formatWorldMessageTime(message),
                                onName:
                                  senderId === self
                                    ? undefined
                                    : () => setCard((open) => (open === message.id ? null : message.id)),
                              }
                            : undefined
                        }
                        quote={
                          reply && !isMuted
                            ? {
                                name: people.nameOf(reply.playerId, byId.get(reply.id)?.sender.displayName),
                                aspect: aspectOf(reply.playerId),
                                excerpt: reply.excerpt,
                                onShow: () => quoted.show(reply.id),
                              }
                            : undefined
                        }
                        mentionsMe={
                          !isMuted && mentions(messageParts(message.content, mentionable.names), mentionable.me)
                        }
                        lit={quoted.lit === message.id}
                        onReply={isMuted ? undefined : () => setReplying(message)}
                      >
                        {isMuted ? (
                          <span className="text-hud-cue">{words.chat.muted}</span>
                        ) : (
                          <>
                            {place?.name !== message.content.trim() && (
                              <MessageText
                                content={message.content}
                                names={mentionable.names}
                                me={mentionable.me}
                                aspectOfName={(name) => mentionable.aspectByName?.get(name.toLowerCase()) ?? null}
                                onLink={links.open}
                              />
                            )}
                            {place && (
                              <>
                                {" "}
                                <PlaceChip place={place} />
                              </>
                            )}
                          </>
                        )}
                      </MessageRow>
                      {card === message.id && <PlayerCard playerId={senderId} name={senderName} />}
                    </Fragment>
                  );
                })}
                {messages.length === 0 && !zone.isFetchingHistory && !zone.historyError && (
                  <li className="text-hud-body text-hud-cue">{words.chat.noMessages}</li>
                )}
              </ul>
            </div>
            {hasNewer && <JumpToLatest onJump={jumpToLatest} />}
          </div>
        )}
      </div>
      {refusal && <p className="px-3 text-hud-label text-hud-warn">{REFUSALS[refusal]}</p>}
      {readOnly ? (
        <p className="px-3 py-2 text-hud-label text-hud-cue">{words.chat.registeredWrite}</p>
      ) : timeoutLeft !== null ? (
        <div role="status" className="border-t border-hud-divider px-3 pb-3 pt-2.5">
          <p className="text-hud-body">{words.chat.writeAgainIn(formatDuration(timeoutLeft))}</p>
          <p className="text-hud-label text-hud-cue">{words.chat.timeoutReason}</p>
        </div>
      ) : (
        <MessageComposer
          onSend={async (value, place) => {
            if (!resolvedZoneId) return;
            const metadata = {
              ...(replying &&
                replyMetadata({ id: replying.id, playerId: replying.sender.playerId, content: replying.content })),
              ...(place && placeMetadata(place)),
            };
            await sendMessage({
              content: value,
              zoneId: resolvedZoneId,
              ...(Object.keys(metadata).length > 0 ? { metadata } : {}),
            });
            setReplying(null);
          }}
          placeholder={`${words.chat.message} ${name}`}
          disabled={!hasChannelAccess || muted === null}
          mentions={mentionable.choices}
          replying={
            replying
              ? {
                  name: people.nameOf(replying.sender.playerId, replying.sender.displayName),
                  aspect: aspectOf(replying.sender.playerId),
                  excerpt: replying.content,
                  onCancel: () => setReplying(null),
                }
              : undefined
          }
        />
      )}
      {links.asking}
    </section>
  );
}
