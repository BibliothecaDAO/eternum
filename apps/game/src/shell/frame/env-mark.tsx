import { words } from "@/ui/design-system/kit/words";
import { IS_DEV_ENVIRONMENT } from "./environment";

/**
 * The dev environment's two marks (brand.html): a dashed Dev chip just outside the lockup's clear space and a hatched
 * edge along the top of every page. No colour of its own, so it never reads as a warning; nothing on production.
 */
export const EnvChip = () =>
  IS_DEV_ENVIRONMENT ? (
    <span className="rounded-md border-[1.5px] border-dashed border-kit-muted px-[7px] py-1 font-body text-sm font-semibold leading-none text-kit-cream">
      {words.app.dev}
    </span>
  ) : null;
