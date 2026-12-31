import { isAppleMobile } from "@/pwa/browser-capabilities";
import { useInstallState } from "@/pwa/install-state";
import { windowKit } from "@/three/game-ui/window-kit";
import { icon } from "@/three/ui/ui-kit";
import { text } from "@/three/ui/ui-node";
import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import { type IconMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { MessageCard } from "./message-card";

const STEP_ICON = 28;

type Step = readonly [picture: IconMeaning, word: string];

const close = () => useInstallState.setState({ steps: false });

export const InstallCard = () => {
  const asked = useInstallState(({ steps }) => steps);
  if (!asked) return null;
  const PHONE_STEPS: readonly Step[] = [
    ["share", words.appState.share],
    ["download", words.appState.addToHomeScreen],
    ["check", words.appState.add],
  ];
  const MAC_STEPS: readonly Step[] = [
    ["menu", words.appState.file],
    ["download", words.appState.addToDock],
  ];

  const onPhone = isAppleMobile();
  return (
    <MessageCard
      name="install"
      title={onPhone ? words.addToHomeScreen : words.appState.addToDock}
      lines={[]}
      rows={(onPhone ? PHONE_STEPS : MAC_STEPS).map(stepRow)}
      dismiss={words.close}
      close={close}
    />
  );
};

const stepRow = ([picture, word]: Step, index: number) =>
  windowKit().listRow({
    key: word,
    lead: [
      text(String(index + 1), windowKit().look.type.heading, windowKit().look.tone.gold),
      icon(courtIcon(picture), STEP_ICON),
    ],
    title: word,
  });
