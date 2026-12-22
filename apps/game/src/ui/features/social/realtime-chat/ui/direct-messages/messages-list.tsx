import { HudAspectName, HudButton, HudChip, HudRow } from "@/ui/design-system/kit/hud-elements";
import { words } from "@/ui/design-system/kit/words";
import type { AspectId } from "@bibliothecadao/types";

import { useRealtimeChatActions, useRealtimeChatSelector } from "../../hooks/use-realtime-chat";
import { useChatPeople } from "../../hooks/use-chat-people";
import { whenSent } from "../../model/message-grouping";
import { useConversations } from "../../hooks/use-conversations";
import { useMute } from "../../hooks/use-mute";
import { ChatPortrait } from "../shared/chat-portrait";
import { useChatPlayerAspect } from "../shared/use-chat-map";

/**
 * Messages: the player's private conversations, the latest first, each by the other player's name with its last line,
 * and what is unread in it, else when it was last written. A press opens it. A conversation with nothing written yet is
 * not listed; one starts from a player's name in a room. Last, every player the player muted, from the server's block
 * list, each with Unmute: a muted player's conversation is kept, as the server sends it, and not listed (threadShown);
 * their messages never arrive. Until the block list is read, nothing is listed.
 */
export function MessagesList() {
  const actions = useRealtimeChatActions();
  const online = useRealtimeChatSelector((state) => state.onlinePlayers);
  const people = useChatPeople();
  const aspectOf = useChatPlayerAspect();
  const { conversations, muted, known } = useConversations();

  if (!known)
    return <p className="flex flex-1 items-center justify-center text-hud-body text-hud-cue">{words.chat.loading}</p>;
  if (conversations.length === 0 && muted.length === 0)
    return (
      <p className="flex flex-1 items-center justify-center text-hud-body text-hud-muted">{words.chat.noMessages}</p>
    );
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto p-1.5">
      {conversations.map(({ other, last, unreadCount }) => {
        const name = people.nameOf(other, online[other]?.displayName);
        return (
          <HudRow
            key={other}
            lead={<ChatPortrait playerId={other} size="lg" className="rounded-full" />}
            label={name}
            title={<HudAspectName aspect={aspectOf(other)}>{name}</HudAspectName>}
            detail={<span className="block truncate">{last.content}</span>}
            trail={
              unreadCount > 0 ? (
                <HudChip tone="bad" label={words.chat.unread}>
                  {unreadCount}
                </HudChip>
              ) : (
                <span className="text-hud-label text-hud-cue">{whenSent(last.createdAt)}</span>
              )
            }
            onClick={() => actions.openConversation(other)}
          />
        );
      })}
      {muted.length > 0 && (
        <section aria-label={words.chat.mutedPlayers} className="mt-2 flex flex-col gap-0.5">
          <h3 className="px-1.5 text-hud-label text-hud-cue">{words.chat.mutedPlayers}</h3>
          {muted.map((playerId) => (
            <MutedPlayer
              key={playerId}
              playerId={playerId}
              name={people.nameOf(playerId, online[playerId]?.displayName)}
              aspect={aspectOf(playerId)}
            />
          ))}
        </section>
      )}
    </div>
  );
}

/** A muted player in Messages: their portrait and name, and Unmute, which brings their conversation back. */
const MutedPlayer = ({ playerId, name, aspect }: { playerId: string; name: string; aspect: AspectId | null }) => {
  const { toggle } = useMute(playerId);
  return (
    <HudRow
      lead={<ChatPortrait playerId={playerId} size="lg" className="rounded-full" />}
      title={<HudAspectName aspect={aspect}>{name}</HudAspectName>}
      controls={
        <HudButton kind="secondary" size="sm" onClick={toggle}>
          {words.chat.unmute}
        </HudButton>
      }
    />
  );
};
