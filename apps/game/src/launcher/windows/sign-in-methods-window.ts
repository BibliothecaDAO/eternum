import { sharedWords } from "@bibliothecadao/types";

import { read } from "@/three/ui/ui-kit";
import { words } from "@/ui/design-system/kit/words";

import { settingRow } from "./setting-row";
import { smallWindow } from "./small-window";
import type { SignInMethod } from "./use-sign-in-methods";
import { useSmallWindow } from "./window-slot";

export const SignInMethodsWindow = ({
  methods,
  email,
  onClose,
}: {
  methods: readonly SignInMethod[];
  email: string;
  onClose: () => void;
}) => {
  useSmallWindow(
    smallWindow({
      title: words.profile.signInMethods,
      close: onClose,
      gap: 6,
      body: () =>
        methods.length === 0
          ? [read(sharedWords.unknown)]
          : methods.map(({ icon, name }) =>
              settingRow({ lead: icon, title: name, detail: icon === "mail" ? email : undefined }),
            ),
    }),
  );
  return null;
};
