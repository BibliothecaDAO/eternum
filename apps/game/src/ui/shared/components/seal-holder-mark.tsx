import { useSealHolder } from "@/hooks/use-seal-holder";
import { HudSealMark } from "@/ui/design-system/kit/hud-elements";

export const SealHolderMark = ({
  account,
  held,
  size,
}: {
  account?: string | bigint | null;
  held?: boolean;
  size?: number;
}) => (useSealHolder(account, held) ? <HudSealMark size={size} /> : null);
