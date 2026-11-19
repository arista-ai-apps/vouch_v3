import { ReactNode } from "react";

/**
 * Shared table cells. Every table in the app builds its rows from these, so an invoice number,
 * a party name, an amount or a status pill looks identical wherever it appears.
 * Typography lives in globals.css (.cell-*, .pill-*); these components only pick the right classes.
 */

export const inr = (n: number | null | undefined) =>
  n || n === 0 ? `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}` : "—";

export const shortDate = (d?: string | null) => (d ? new Date(d).toLocaleDateString("en-IN") : "");

export function IndexCell({ n }: { n: number }) {
  return <td className="audit-table-cell text-center"><span className="cell-sub">{n}</span></td>;
}

/** Invoice / sale / document number, with an optional muted line under it (usually the date). */
export function IdCell({ id, sub }: { id?: string | null; sub?: ReactNode }) {
  return (
    <td className="audit-table-cell">
      <p className="cell-id">{id || "—"}</p>
      {sub ? <p className="cell-sub">{sub}</p> : null}
    </td>
  );
}

/** Vendor / buyer name, with an optional muted mono line under it (usually the GSTIN). */
export function PartyCell({ name, sub }: { name?: string | null; sub?: string | null }) {
  return (
    <td className="audit-table-cell">
      <p className="cell-name">{name || "—"}</p>
      {sub ? <p className="cell-sub mono">{sub}</p> : null}
    </td>
  );
}

/** Right-aligned amount with an optional muted line under it. */
export function NumCell({ value, sub, strong }: { value: ReactNode; sub?: ReactNode; strong?: boolean }) {
  return (
    <td className="audit-table-cell text-right">
      <p className={`cell-num${strong ? " strong" : ""}`}>{value}</p>
      {sub ? <p className="cell-sub">{sub}</p> : null}
    </td>
  );
}

/** Plain descriptive text. `mono` for codes (HSN), `wrap` to let long sentences flow. */
export function TextCell({ children, mono, wrap, align }: { children: ReactNode; mono?: boolean; wrap?: boolean; align?: "right" }) {
  return (
    <td className={`audit-table-cell${align === "right" ? " text-right" : ""}`}>
      <p className={`cell-text${mono ? " mono" : ""}${wrap ? " wrap" : ""}`}>{children}</p>
    </td>
  );
}

export type Tone = "danger" | "warning" | "success" | "neutral" | "info";

export function Pill({ tone, icon, children }: { tone: Tone; icon?: ReactNode; children: ReactNode }) {
  return <span className={`chip pill-${tone}`}>{icon}{children}</span>;
}

export function PillCell({ tone, icon, children, align }: { tone: Tone; icon?: ReactNode; children: ReactNode; align?: "right" }) {
  return (
    <td className={`audit-table-cell${align === "right" ? " text-right" : ""}`}>
      <Pill tone={tone} icon={icon}>{children}</Pill>
    </td>
  );
}

/** Row actions: always right-aligned icon buttons of one size. */
export function ActionsCell({ children }: { children: ReactNode }) {
  return (
    <td className="audit-table-cell text-right">
      <div className="row-actions">{children}</div>
    </td>
  );
}

export function matchTone(status?: string | null): Tone {
  if (status === "matched") return "success";
  if (status && status.includes("itc_review")) return "warning";
  return "danger";
}

const MATCH_LABELS: Record<string, string> = {
  matched: "Matched",
  partial_match: "Partial match",
  missing_in_2b_and_pr: "Not in PR & 2B",
  missing_only_from_pr: "Not in PR",
  missing_in_2b_itc_review: "Not in 2B · ITC",
  not_in_sales_register: "Not in register",
};

export function matchLabel(status: string) {
  return MATCH_LABELS[status] ?? status.replace(/_/g, " ");
}
