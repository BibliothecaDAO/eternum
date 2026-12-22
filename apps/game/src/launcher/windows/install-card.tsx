import { isAppleMobile } from "@/pwa/browser-capabilities";
import { useInstallState } from "@/pwa/install-state";
import { icon, listRow, TONE, TYPE } from "@/three/ui/ui-kit";
import { text } from "@/three/ui/ui-node";
import { type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { MessageCard } from "./message-card";

const STEP_ICON = 28;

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
      rows={(onPhone ? PHONE_STEPS : MAC_STEPS).map(stepRow)}
      dismiss={words.close}
      close={close}
    />
  );
};

const stepRow = ([picture, word]: Step, index: number) =>
  listRow({
    key: word,
    lead: [text(String(index + 1), TYPE.heading, TONE.gold), icon(iconUrl(picture), STEP_ICON)],
    title: word,
  });
