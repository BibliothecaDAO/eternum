import { GAME_MODES, type GameModeName } from "@bibliothecadao/types";
import { useCallback, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";

import { InterfaceStage } from "@/shell/three-page/interface-stage";
import { type StageMounting, useInterfaceStage } from "@/shell/three-page/use-interface-stage";
import { hudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { APP_LOOK, type UiLook } from "@/three/ui/ui-look";
import { iconUrl, LINK_PREVIEW } from "@/ui/design-system/icon-meaning";

import { type GalleryStand, galleryScreen } from "./gallery";
import { mountGalleryStage } from "./gallery-stage";

import "./view.css";

export function AppKitView() {
  const [params] = useSearchParams();
  return <KitGallery key={String(params.get("device"))} look={APP_LOOK} phone={params.get("device") === "phone"} />;
}

export function MatchKitView() {
  const [params] = useSearchParams();
  const asked = params.get("mode");
  const mode: GameModeName = GAME_MODES.find((known) => known === asked) ?? "frontier";
  const phone = params.get("device") === "phone";
  return <KitGallery key={String(phone)} look={hudLook(mode, phone)} phone={phone} />;
}

const KitGallery = ({ look, phone }: { look: UiLook; phone: boolean }) => {
  const kit = useMemo(() => kitOf(look), [look]);
  const [held, setHeld] = useState<Readonly<Record<string, unknown>>>({});
  const hold: GalleryStand["hold"] = (key, first) => [
    (held[key] ?? first) as typeof first,
    (value) => setHeld((before) => ({ ...before, [key]: value })),
  ];
  const ground = look.tone.raised;
  const mount = useCallback((mounting: StageMounting) => mountGalleryStage({ ...mounting, ground }), [ground]);
  const { stage: _stage, ...shown } = useInterfaceStage(
    (width, height) =>
      galleryScreen({ kit, look, phone, hold, iconUrl: iconUrl("crown"), pictureUrl: LINK_PREVIEW }, { width, height }),
    mount,
    kit.viewStyle,
  );
  return (
    <div className="kit-gallery" data-phone={phone || undefined}>
      <InterfaceStage {...shown} />
    </div>
  );
};
