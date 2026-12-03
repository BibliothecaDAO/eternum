import type { ReactNode } from "react";

export const FOLD_CLASS = "docs-fold";

export function Fold({ label, children }: { label: string; children: ReactNode }) {
  return (
    <details className={FOLD_CLASS}>
      <summary>{label}</summary>
      <div className="docs-fold-body">{children}</div>
    </details>
  );
}
