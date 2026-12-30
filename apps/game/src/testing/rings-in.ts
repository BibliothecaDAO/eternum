import { type GloryTier, gloryTiers } from "@bibliothecadao/types";

export const ringsIn = (part: Element): GloryTier[] =>
  gloryTiers.filter(({ name }) => part.querySelector(`span[aria-label="${name}"]`)).map(({ id }) => id);
