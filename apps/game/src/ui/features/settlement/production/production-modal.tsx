import { Suspense, type ComponentProps } from "react";
import { lazyComponent } from "@/utils/lazy-component";

import { HudLoading } from "@/ui/design-system/kit/hud-elements";
import { ProductionPopupShell } from "./production-popup-shell";

const ProductionContent = lazyComponent(() => import("./production-modal-content"), "ProductionModal");

export const ProductionModal = (props: ComponentProps<typeof ProductionContent>) => (
  <Suspense
    fallback={
      <ProductionPopupShell>
        <HudLoading line="Loading production…" />
      </ProductionPopupShell>
    }
  >
    <ProductionContent {...props} />
  </Suspense>
);
