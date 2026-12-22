import { isAppleMobile } from "@/pwa/browser-capabilities";
import { useInstallState } from "@/pwa/install-state";
import { type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { MessageCard } from "./message-card";

type Step = readonly [picture: IconMeaning, word: string];

const PHONE_STEPS: readonly Step[] = [
  ["share", words.appState.share],
  ["download", words.appState.addToHomeScreen],
  ["check", words.appState.add],
];
const MAC_STEPS: readonly Step[] = [
  ["menu", words.appState.file],
  ["download", words.appState.addToDock],
];

const close = () => useInstallState.setState({ steps: false });

export const InstallCard = () => {
  const asked = useInstallState(({ steps }) => steps);
  if (!asked) return null;
  const onPhone = isAppleMobile();
  return (
    <MessageCard
      name="install"
      title={onPhone ? words.addToHomeScreen : words.appState.addToDock}
      painting="frontier-mist"
      focus={[0.5, 0.62]}
      medal="download"
      lines={[]}
      steps={(onPhone ? PHONE_STEPS : MAC_STEPS).map(([picture, word]) => ({ iconUrl: iconUrl(picture), word }))}
      dismiss={words.close}
      close={close}
    />
  );
};
