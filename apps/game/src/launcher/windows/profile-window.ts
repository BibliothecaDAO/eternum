import { iconUrl } from "@/ui/design-system/icon-meaning";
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
import { windowKit } from "@/three/game-ui/window-kit";
import { row, type UiBox, type UiChildren } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";
import { nameRefusal } from "@/ui/modules/identity/identity-failures";

import { smallWindow } from "./small-window";
import { useSmallWindow } from "./window-slot";

const PORTRAITS_ACROSS = 6;
const PORTRAIT_GAP = 8;
const CHOSEN_MARK = { label: "", size: 24, iconUrl: iconUrl("check"), tint: "good" } as const;

export const useProfileForm = (user: Session["user"], firstPortrait: string | null, onSaved: () => void) => {
  const current = profileOfIdentityUser(user).name;
  const [typed, setTyped] = useState(current ?? user.suggestedName ?? "");
  const [face, setFace] = useState<string | null>(user.image ?? firstPortrait);
  const [saving, setSaving] = useState(false);
  const [refusal, setRefusal] = useState<{ name: string; line: string } | null>(null);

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
      setRefusal({ name, line: nameRefusal(cause) });
    } finally {
      setSaving(false);
    }
  };
  return {
    typed,
    face,
    violation,
    refusal: refusal?.name === name ? refusal.line : null,
    canSave,
    saving,
    type: setTyped,
    choose: setFace,
    save: () => void save(),
  };
};

export type ProfileForm = ReturnType<typeof useProfileForm>;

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
  useSmallWindow(
    smallWindow({
      title,
      close: onClose,
      gap: 16,
      body: (width) => profileForm(form, width),
    }),
  );
  return null;
};

export const profileForm = (form: ProfileForm, width: number): UiChildren => {
  const empty = form.typed.trim() === "";
  return [
    windowKit().typingField({
      label: words.signIn.yourName,
      labelUnseen: true,
      autofill: "nickname",
      value: form.typed,
      mostLetters: NAME_MAX_LENGTH,
      hint: empty ? words.signIn.pickName : undefined,
      error: form.refusal ?? (empty ? undefined : (form.violation ?? undefined)),
      alertsError: form.refusal !== null,
      attributes: { enterkeyhint: "done" },
      onType: form.type,
      onKey: (key) => {
        if (key !== "Enter") return false;
        form.save();
        return true;
      },
    }),
    portraitGrid(form.face, form.choose, width),
    windowKit().button(words.profile.save, form.save, {
      kind: "send",
      disabled: !form.canSave,
      busy: form.saving ? words.signIn.saving : undefined,
    }),
  ];
};

const portraitGrid = (chosen: string | null, choose: (portrait: string) => void, width: number): UiBox => {
  const size = Math.floor((width - PORTRAIT_GAP * (PORTRAITS_ACROSS - 1)) / PORTRAITS_ACROSS);
  return row(
    IDENTITY_PORTRAITS.map((id) =>
      windowKit().portrait(playerPortraitUrl(null, id) ?? null, false, size, {
        press: () => choose(id),
        label: `${words.signIn.portrait} ${id}`,
        chosen: chosen === id,
        ...(chosen === id && { marks: { bottomRight: CHOSEN_MARK } }),
      }),
    ),
    {
      gap: PORTRAIT_GAP,
      wrap: true,
      element: { tag: "div", label: words.signIn.portrait, attributes: { role: "radiogroup" } },
    },
  );
};
