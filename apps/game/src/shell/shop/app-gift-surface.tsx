import { AppButton, AppChip, AppNotice } from "@/ui/design-system/kit/app-elements";

import type { GiftedSealCodesSurface } from "./gifted-seal-codes-list";

export const APP_GIFT_SURFACE: GiftedSealCodesSurface = {
  kind: "app",
  heading: (title) => <h3 className="shop-uses__title">{title}</h3>,
  chip: (tone, text) => <AppChip tone={tone}>{text}</AppChip>,
  action: (kind, label, onClick) => (
    <AppButton kind={kind} onClick={onClick}>
      {label}
    </AppButton>
  ),
  notice: (line) => <AppNotice tone="bad" line={line} />,
};
