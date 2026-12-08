import { useEffect, useState } from "react";

import { HudButton, HudField, HudWindow, HudWindowFoot } from "@/ui/design-system/kit/hud-elements";
import { CANCEL, STRUCTURE_EDIT_WORDS } from "@/ui/design-system/kit/words";

type StructureEditPopupProps = {
  currentName: string;
  originalName: string;
  onConfirm: (newName: string) => void;
  onCancel: () => void;
};

export const StructureEditPopup = ({ currentName, originalName, onConfirm, onCancel }: StructureEditPopupProps) => {
  const [newName, setNewName] = useState(currentName);

  useEffect(() => {
    setNewName(currentName);
  }, [currentName]);

  const trimmedName = newName.trim();
  const isNameUnchanged = trimmedName === currentName.trim();
  const isNameEmpty = trimmedName === "";
  const renamed = Boolean(originalName) && originalName !== currentName;

  return (
    <HudWindow title={STRUCTURE_EDIT_WORDS.title} size="task" onClose={onCancel}>
      <HudWindowFoot>
        <HudButton kind="quiet" onClick={onCancel}>
          {CANCEL}
        </HudButton>
        <HudButton kind="primary" disabled={isNameUnchanged || isNameEmpty} onClick={() => onConfirm(trimmedName)}>
          {STRUCTURE_EDIT_WORDS.save}
        </HudButton>
      </HudWindowFoot>
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <span className="text-hud-label text-hud-muted">{STRUCTURE_EDIT_WORDS.nameLabel}</span>
          <div className="flex items-center gap-2">
            <HudField
              value={newName}
              aria-label={STRUCTURE_EDIT_WORDS.nameField}
              placeholder={STRUCTURE_EDIT_WORDS.namePlaceholder}
              onChange={setNewName}
            />
            {renamed && (
              <HudButton kind="secondary" size="sm" onClick={() => setNewName(originalName)}>
                {STRUCTURE_EDIT_WORDS.restore}
              </HudButton>
            )}
          </div>
          {renamed && (
            <span className="text-hud-label text-hud-muted">{STRUCTURE_EDIT_WORDS.originalName(originalName)}</span>
          )}
          <span className="text-hud-label text-hud-cue">{STRUCTURE_EDIT_WORDS.onlyYou}</span>
        </div>
      </div>
    </HudWindow>
  );
};
