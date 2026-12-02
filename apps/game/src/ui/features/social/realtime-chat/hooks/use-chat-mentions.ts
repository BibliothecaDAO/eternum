import { useIdentitySession } from "@/hooks/context/identity-session";
import type { AspectId } from "@bibliothecadao/types";
import { profileOfIdentityUser } from "@realms-world/identity";
import { useMemo } from "react";

import { useChatMap, useChatPlayerAspect } from "../ui/shared/use-chat-map";
import { useChatPeople } from "./use-chat-people";
import { useRealtimeChatSelector } from "./use-realtime-chat";

export interface MentionablePlayer {
  name: string;
  /** Their portrait; none until their profile is known. */
  portrait: string | null;
  aspect?: AspectId | null;
}

/** A name a player could type: none for an unclaimed one, which reads as an address. */
const typable = (name: string | null | undefined): name is string => Boolean(name) && !/^0x[0-9a-f]+$/i.test(name!);

/**
 * Who chat mentions, in a game and in the app alike: the room's own speakers, the players online, and in a game its
 * registered players (useChatMap), each by a claimed name (an unclaimed player has no name to type); and the
 * signed-in player's own name, which marks a message that mentions them. A player never mentions themselves.
 */
export const useChatMentions = (zoneId?: string) => {
  const gamePlayers = useChatMap()?.players;
  const aspectOf = useChatPlayerAspect();
  const people = useChatPeople();
  const messages = useRealtimeChatSelector((state) => (zoneId ? state.worldZones[zoneId]?.messages : undefined));
  const online = useRealtimeChatSelector((state) => state.onlinePlayers);
  const self = useRealtimeChatSelector((state) => state.identity?.playerId);
  const identity = useIdentitySession();
  const user = identity.status === "signed-in" ? identity.session.user : undefined;
  return useMemo(() => {
    const me = user ? profileOfIdentityUser(user).name : null;
    const others = new Map<string, MentionablePlayer>();
    const aspectByName = new Map<string, AspectId>();
    const add = (name: string | null | undefined, portrait: string | null, aspect?: AspectId | null) => {
      if (!typable(name) || name.toLowerCase() === me?.toLowerCase() || others.has(name)) return;
      others.set(name, { name, portrait, aspect: aspect ?? null });
      if (aspect !== null && aspect !== undefined) aspectByName.set(name.toLowerCase(), aspect);
    };
    for (const player of gamePlayers ?? []) add(player.name, player.portrait, player.aspect);
    for (const { sender } of messages ?? [])
      if (sender.playerId !== self)
        add(
          people.nameOf(sender.playerId, sender.displayName),
          people.portraitOf(sender.playerId),
          aspectOf(sender.playerId),
        );
    for (const player of Object.values(online))
      if (player.playerId !== self)
        add(
          people.nameOf(player.playerId, player.displayName),
          people.portraitOf(player.playerId),
          aspectOf(player.playerId),
        );
    const choices = [...others.values()];
    return { me, choices, names: me ? [...others.keys(), me] : [...others.keys()], aspectByName };
  }, [gamePlayers, aspectOf, messages, online, self, people, user]);
};
