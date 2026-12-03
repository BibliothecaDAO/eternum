import type { ReactNode } from "react";

export function Fold({ label, children }: { label: string; children: ReactNode }) {
  return (
    <details className="docs-fold">
      <summary>{label}</summary>
      <div className="docs-fold-body">{children}</div>
    </details>
  );
}
