import { type AspectId, aspectName, catalogAspectId } from "@bibliothecadao/types";
import { type OpenedShare, sharedMomentOf } from "@realms-world/identity";

import { words } from "@/ui/design-system/kit/words";
import type { AspectOffer } from "@/ui/features/game-entry/aspect-offer";

export interface InviteFacts {
  aspect: AspectId | null;
  from: string | null;
  title: string;
  line: string;
  members: number | null;
  reward: string | null;
}

export interface GateInvite {
  aspect: AspectId | null;
  sender: string | null;
  line: string;
  reward: string | null;
}

export const inviteFactsOf = (shared: OpenedShare): InviteFacts => {
  if (shared.kind !== "aspect")
    return {
      aspect: null,
      from: null,
      title: words.sharedLink.title(shared.name, sharedMomentOf(shared)),
      line: words.sharedLink.pitch,
      members: null,
      reward: null,
    };
  const reward = words.sharedLink.reward;
  if (shared.moment === null || shared.moment === undefined)
    return {
      aspect: null,
      from: null,
      title: words.sharedLink.invites(shared.name),
      line: words.sharedLink.pickAspect,
      members: null,
      reward,
    };
  const aspect = catalogAspectId(shared.moment);
  return {
    aspect,
    from: words.sharedLink.invites(shared.name),
    title: words.aspectStep.join(aspectName(aspect)),
    line: words.sharedLink.allies,
    members: shared.members,
    reward,
  };
};

export const offerOf = (shared: OpenedShare): AspectOffer | null =>
  shared.kind === "aspect" && shared.moment != null
    ? { aspect: catalogAspectId(shared.moment), sender: shared.name }
    : null;

export const gateInviteOf = (offered: AspectOffer | null, shared: OpenedShare | null): GateInvite | null => {
  if (offered)
    return {
      aspect: offered.aspect,
      sender: offered.sender,
      line: words.sharedLink.invitedTo(offered.sender, aspectName(offered.aspect)),
      reward: words.sharedLink.reward,
    };
  if (!shared) return null;
  const { aspect, title, reward } = inviteFactsOf(shared);
  return { aspect, sender: shared.name, line: title, reward };
};
