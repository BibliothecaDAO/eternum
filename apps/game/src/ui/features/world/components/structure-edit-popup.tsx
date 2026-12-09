import { useEffect, useState } from "react";

import { HudButton, HudField, HudWindow, HudWindowFoot } from "@/ui/design-system/kit/hud-elements";
import { words } from "@/ui/design-system/kit/words";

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
    <HudWindow title={words.structureEdit.title} size="task" onClose={onCancel}>
      <HudWindowFoot>
        <HudButton kind="quiet" onClick={onCancel}>
          {words.cancel}
        </HudButton>
        <HudButton kind="primary" disabled={isNameUnchanged || isNameEmpty} onClick={() => onConfirm(trimmedName)}>
          {words.structureEdit.save}
        </HudButton>
      </HudWindowFoot>
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <span className="text-hud-label text-hud-muted">{words.structureEdit.nameLabel}</span>
          <div className="flex items-center gap-2">
            <HudField
              value={newName}
              aria-label={words.structureEdit.nameField}
              placeholder={words.structureEdit.namePlaceholder}
              onChange={setNewName}
            />
            {renamed && (
              <HudButton kind="secondary" size="sm" onClick={() => setNewName(originalName)}>
                {words.structureEdit.restore}
              </HudButton>
            )}
          </div>
          {renamed && (
            <span className="text-hud-label text-hud-muted">{words.structureEdit.originalName(originalName)}</span>
          )}
          <span className="text-hud-label text-hud-cue">{words.structureEdit.onlyYou}</span>
        </div>
      </div>
    </HudWindow>
  );
};
