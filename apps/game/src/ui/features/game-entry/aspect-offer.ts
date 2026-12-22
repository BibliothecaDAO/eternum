import { aspects, catalogAspectId, leastJoinedAspect, orderAspect, type AspectId } from "@bibliothecadao/types";
import type { JoinedShare } from "@realms-world/identity";

/** The Aspect a friend's link invited the account to, and who sent it (null when the sender has no name yet). */
export type AspectOffer = { aspect: AspectId; sender: string | null };

export const aspectOffer = (
  joined: JoinedShare,
  game: { chainId: string; gameId: number } | null,
): AspectOffer | null => {
  if (joined === null || joined.kind !== "aspect" || joined.moment === null) return null;
  if (joined.chainId !== null && (joined.chainId !== game?.chainId || joined.gameId !== game.gameId)) return null;
  return { aspect: catalogAspectId(joined.moment), sender: joined.name };
};

export const preselectedAspect = (
  kept: AspectId | null,
  offered: AspectOffer | null,
  members: ((aspect: AspectId) => number) | null,
): AspectId | null => kept ?? offered?.aspect ?? (members && leastJoinedAspect(members));

export const invitedFirst = (invite: AspectOffer | null) =>
  invite === null
    ? aspects
    : [...aspects.filter(({ id }) => id === invite.aspect), ...aspects.filter(({ id }) => id !== invite.aspect)];

export const aspectOfOrder = (orderId: number): AspectId => {
  const aspect = orderAspect(orderId);
  if (aspect === null) throw new Error(`Order ${orderId} belongs to no Aspect`);
  return aspect;
};
