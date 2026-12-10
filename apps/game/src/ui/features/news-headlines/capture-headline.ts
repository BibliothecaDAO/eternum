import { CAPTURE_AFTERMATH, isViewerOwner } from "@bibliothecadao/eternum";
import { sharedWords, aspectName, catalogAspectId, NEUTRAL_OWNER_NAME, StructureType } from "@bibliothecadao/types";
import type { NotificationKind } from "@bibliothecadao/notifications";
import type { IconMeaning } from "@/ui/design-system/icon";
import { words } from "@/ui/design-system/kit/words";
import type { DeepHeadline, Headline, HeadlinePart } from "./headline-types";

/** A realm or hyperstructure that changed hands, as the native Structure row's transition shows it. */
interface Capture {
  structureId: number;
  isHyperstructure: boolean;
  /** The structure's shared name; null when the world reader does not hold it yet. */
  structureName: string | null;
  previousOwner: bigint;
  newOwner: bigint;
  site: { x: number; y: number } | null;
  /** The player this client views, who reads as "you" when the capture was theirs to lose. */
  viewer: bigint | null;
  at: number;
}

/**
 * The War Report for a capture: who took what from whom, and, when a player held it, what went with it. The viewer who
 * lost it reads "from you".
 */
export function buildCaptureHeadline(capture: Capture): Headline {
  const type = capture.isHyperstructure ? "hyper-capture" : "realm-fall";
  const playerLost = isViewerOwner(capture.previousOwner, capture.viewer);
  const structure =
    capture.structureName ?? (capture.isHyperstructure ? words.headline.aHyperstructure : words.headline.aStructure);
  const holder = playerLost ? words.headline.you : owner(capture.previousOwner);
  const taken: HeadlinePart[] = [owner(capture.newOwner), words.headline.took(structure), holder];
  return {
    id: `capture:${capture.structureId}:${capture.previousOwner}:${capture.newOwner}:${capture.at}`,
    type,
    icon: type,
    title: captureTitle(capture.isHyperstructure, isViewerOwner(capture.newOwner, capture.viewer), playerLost),
    description: capture.previousOwner === 0n ? taken : [...taken, `. ${CAPTURE_AFTERMATH}.`],
    location: capture.site ? { ...capture.site, entityId: capture.structureId } : undefined,
    timestamp: capture.at,
  };
}

/** An owner as the line names it: nobody's is the neutral side, a player is named where the line is drawn. */
const owner = (account: bigint): HeadlinePart => (account === 0n ? NEUTRAL_OWNER_NAME : { player: account });

const captureTitle = (isHyperstructure: boolean, playerTook: boolean, playerLost: boolean) => {
  if (isHyperstructure) return words.headline.hyperstructureSeized;
  if (playerTook) return words.headline.realmCaptured;
  if (playerLost) return words.headline.realmLost;
  return words.headline.realmFalls;
};

/** Realms and hyperstructures; rifts and camps change hands too often to be news. */
export const NEWSWORTHY_CAPTURES = new Set<StructureType>([StructureType.Realm, StructureType.Hyperstructure]);

interface DeepCapture {
  structureId: number;
  site: { name: string; icon: IconMeaning; beast: string; at: { x: number; y: number } | null };
  newOwner: bigint;
  takerAspect: number;
  holderAspect: number | undefined;
  viewerAspects: ReadonlySet<number>;
  at: number;
}

export function buildDeepCaptureHeadline(capture: DeepCapture): DeepHeadline {
  const taker = capture.takerAspect;
  const holder = capture.holderAspect;
  const ours = (aspect: number | undefined) => aspect !== undefined && capture.viewerAspects.has(aspect);
  const lost = ours(holder) && !ours(taker);
  const site = capture.site.name;
  const takerName = aspectName(taker);
  return {
    id: `deep-capture:${capture.structureId}:${holder ?? 0}:${taker}:${capture.at}`,
    type: "deep-capture",
    look: {
      icon: capture.site.icon,
      eyebrow: lost ? words.deepCapture.siteLost : words.deepCapture.eyebrow(takerName),
      ...(lost ? { tone: "bad" as const } : {}),
      aspect: catalogAspectId(taker),
    },
    title: lost
      ? words.deepCapture.lost(site)
      : holder === undefined
        ? words.deepCapture.taken(site)
        : words.deepCapture.seized(site),
    description: [
      { player: capture.newOwner },
      words.deepCapture.sentence(
        holder === undefined
          ? sharedWords.deepCaptureLines.slew(takerName, capture.site.beast, site)
          : sharedWords.deepCaptureLines.seized(takerName, site, aspectName(holder)),
      ),
    ],
    location: capture.site.at ? { ...capture.site.at, entityId: capture.structureId } : undefined,
    timestamp: capture.at,
  };
}

export type DeepAttackKind = Extract<NotificationKind, "guard-attacked" | "guard-fell" | "aspect-site-attacked">;

export interface DeepAttack {
  structureId: number;
  site: { name: string; icon: IconMeaning; at: { x: number; y: number } | null };
  target: DeepAttackKind;
  aspect: number;
  at: number;
}

export function buildDeepAttackHeadline(attack: DeepAttack): DeepHeadline {
  const card = deepAttackCard(attack.target, attack.site.name);
  return {
    id: `deep-attack:${attack.structureId}:${attack.target}:${attack.at}`,
    type: "deep-attack",
    look: { icon: attack.site.icon, eyebrow: card.kicker, tone: "bad", aspect: catalogAspectId(attack.aspect) },
    title: card.title,
    description: [card.line],
    location: attack.site.at ? { ...attack.site.at, entityId: attack.structureId } : undefined,
    timestamp: attack.at,
  };
}

const deepAttackCard = (target: DeepAttack["target"], site: string) => {
  const cards = sharedWords.alerts.cards;
  if (target === "guard-fell") return { kicker: cards.guardFell.kicker, ...sharedWords.alerts.pushes.guardFell(site) };
  if (target === "guard-attacked") return { ...cards.guardAttacked, line: cards.guardAttackedLine(site, 1) };
  return { ...cards.aspectSiteAttacked, line: cards.aspectSiteAttackedLine(site) };
};
