import { useNavigate } from "react-router-dom";

import { useControllerWallet } from "@/hooks/context/controller-wallet";
import { useIdentitySession } from "@/hooks/context/identity-session";
import { payoutAddressOf } from "@/hooks/context/payout-wallet";
import { linkWalletHref } from "@/shell/profile/settings-route";
import { useStandingPrompt } from "@/shell/standing-prompts";
import { button, notice } from "@/three/ui/ui-kit";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { MessageCard } from "./message-card";

const openMigration = () => window.open("https://controller.realms.party/", "_blank", "noopener,noreferrer");

const migrationLink = () => button(words.wallet.migrate, openMigration, { iconUrl: iconUrl("external-link") });

export const controllerNotice = () =>
  notice({ tint: "warn", line: words.wallet.controllerMove, action: migrationLink() });

export const ControllerMigration = () => {
  const identity = useIdentitySession();
  const linked = identity.status === "signed-in" ? payoutAddressOf(identity.session.user) : null;
  const controller = useControllerWallet(linked);
  const prompt = useStandingPrompt("controller-migration", controller === true);
  const navigate = useNavigate();
  if (!prompt.open || !controller) return null;
  return (
    <MessageCard
      name="controller-migration"
      title={words.wallet.switchWallet}
      painting="season-citadel"
      medal="backpack"
      close={prompt.close}
      lines={[{ text: words.wallet.controllerMove }, { text: words.wallet.checkPrizes }]}
      rows={[migrationLink()]}
      action={{
        label: words.wallet.changePayout,
        press: () => {
          prompt.close();
          navigate(linkWalletHref("/"));
        },
      }}
    />
  );
};
