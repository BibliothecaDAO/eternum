import {
  IDENTITY_PORTRAITS,
  NAME_MAX_LENGTH,
  nameRuleViolation,
  profileOfIdentityUser,
  type Session,
} from "@realms-world/identity";
import { useState } from "react";

import { identityClient } from "@/hooks/context/identity-session";
import { playerPortraitUrl } from "@/services/identity/player-portrait";
import { button, portrait } from "@/three/ui/ui-kit";
import { row, type UiBox, type UiChildren } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { nameRefusal } from "@/ui/modules/identity/identity-failures";

import { failureText } from "./failure-text";
import { smallWindow } from "./small-window";
import { typingField } from "./window-kit";
import { useSmallWindow } from "./window-slot";

const PORTRAITS_ACROSS = 4;
const PORTRAIT_GAP = 10;
const CHOSEN_MARK = { label: "", size: 24, iconUrl: iconUrl("check"), tint: "good" } as const;

const useProfileForm = (user: Session["user"], firstPortrait: string | null, onSaved: () => void) => {
  const current = profileOfIdentityUser(user).name;
  const [typed, setTyped] = useState(current ?? user.suggestedName ?? "");
  const [face, setFace] = useState<string | null>(user.image ?? firstPortrait);
  const [saving, setSaving] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);

  const name = typed.trim();
  const violation = nameRuleViolation(name);
  const changed = name !== current || face !== (user.image ?? null);
  const canSave = violation === null && changed && !saving;
  const save = async () => {
    if (!canSave) return;
    setSaving(true);
    setRefusal(null);
    try {
      await identityClient.updateUser({ name, ...(face !== null && { image: face }) });
      onSaved();
    } catch (cause) {
      setRefusal(nameRefusal(cause));
    } finally {
      setSaving(false);
    }
  };
  const type = (next: string) => {
    setRefusal(null);
    setTyped(next);
  };
  return { typed, face, violation, refusal, canSave, saving, type, choose: setFace, save: () => void save() };
};

type ProfileForm = ReturnType<typeof useProfileForm>;

export const ProfileWindow = ({
  title,
  user,
  firstPortrait = null,
  onSaved,
  onClose,
}: {
  title: string;
  user: Session["user"];
  firstPortrait?: string | null;
  onSaved: () => void;
  onClose: () => void;
}) => {
  const form = useProfileForm(user, firstPortrait, onSaved);
  useSmallWindow(smallWindow({ title, close: onClose, gap: 16, body: (width) => profileForm(form, width) }));
  return null;
};

const profileForm = (form: ProfileForm, width: number): UiChildren => {
  const empty = form.typed.trim() === "";
  return [
    typingField({
      label: words.signIn.yourName,
      autofill: "nickname",
      value: form.typed,
      mostLetters: NAME_MAX_LENGTH,
      hint: empty ? words.signIn.pickName : undefined,
      error: empty ? undefined : (form.violation ?? undefined),
      onType: form.type,
      onKey: (key) => {
        if (key !== "Enter") return false;
        form.save();
        return true;
      },
    }),
    failureText(form.refusal),
    portraitGrid(form.face, form.choose, width),
    button(words.profile.save, form.save, {
      kind: "primary",
      iconUrl: iconUrl("check"),
      size: "large",
      disabled: !form.canSave,
      busy: form.saving ? words.signIn.saving : undefined,
    }),
  ];
};

const portraitGrid = (chosen: string | null, choose: (portrait: string) => void, width: number): UiBox => {
  const size = Math.floor((width - PORTRAIT_GAP * (PORTRAITS_ACROSS - 1)) / PORTRAITS_ACROSS);
  return row(
    IDENTITY_PORTRAITS.map((id) =>
      row([facePortrait(id, chosen === id, size)], {
        key: id,
        element: {
          tag: "button",
          label: `${words.signIn.portrait} ${id}`,
          press: () => choose(id),
          attributes: { role: "radio", "aria-checked": String(chosen === id) },
        },
      }),
    ),
    {
      gap: PORTRAIT_GAP,
      wrap: true,
      element: { tag: "div", label: words.signIn.portrait, attributes: { role: "radiogroup" } },
    },
  );
};

const facePortrait = (id: string, chosen: boolean, size: number): UiBox =>
  portrait(playerPortraitUrl(null, id) ?? null, false, size, {
    ...(chosen && { border: "good", marks: { bottomRight: CHOSEN_MARK } }),
  });
