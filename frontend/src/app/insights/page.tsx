"use client";

import DashboardLayout from "@/components/DashboardLayout";
import { useEffect, useMemo, useState } from "react";
import { Loader2, RefreshCw, ShieldAlert, Truck, Copy, Landmark, TrendingUp, Tags } from "lucide-react";

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:8000";
const API_BASE = `${BACKEND_URL}/api/v1`;

interface Row {
  invoice_id: number; filename: string; invoice_number: string | null; invoice_date: string | null;
  vendor_name: string | null; description: string | null; hsn_code: string | null;
  total_value: number; gst_amount: number; category: string; is_service: boolean;
  itc_status: string; itc_reason: string; eway_status: string; eway_required_reason: string;
  eway_bill_no: string | null; duplicate_reason: string; anomalies: string[]; flags: string[];
}
interface Tds {
  vendor_name: string; vendor_gstin: string; fy: string; section: string; basis: string;
  aggregate_value: number; threshold: number; indicative_tds: number; invoices: number; status: string;
}
interface Compliance {
  summary: {
    total_invoices: number; itc_flagged: number; itc_at_risk_amount: number; eway_missing: number;
    duplicates: number; anomalies: number; high_value: number; tds_flags: number;
    categories: { category: string; count: number; value: number }[];
  };
  invoices: Row[]; tds: Tds[];
  thresholds: { eway: number; tds_194q: number; high_value: number; price_deviation_pct: number };
}
interface Month {
  month: string; label: string; purchase_count: number; purchase_total: number; purchase_taxable: number;
  input_gst: number; sales_count: number; sales_total: number; sales_taxable: number; output_gst: number;
  net_gst_payable: number; purchase_mom_pct: number | null; sales_mom_pct: number | null;
}
interface Trends {
  months: Month[];
  totals: { purchase_total: number; sales_total: number; input_gst: number; output_gst: number };
  undated: { purchases: number; sales: number };
}

const inr = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
const compact = (n: number) =>
  Math.abs(n) >= 1e7 ? `₹${(n / 1e7).toFixed(2)} Cr` : Math.abs(n) >= 1e5 ? `₹${(n / 1e5).toFixed(2)} L` : inr(n);

function Stat({ label, value, tone }: { label: string; value: string | number; tone: string }) {
  return (
    <div className="audit-card text-center">
      <p className="text-[10px] uppercase font-black text-slate-400 tracking-widest">{label}</p>
      <p className={`text-2xl font-black mt-1 ${tone}`}>{value}</p>
    </div>
  );
}

function Badge({ children, tone }: { children: React.ReactNode; tone: "red" | "amber" | "green" | "slate" | "blue" }) {
  const map = {
    red: "bg-rose-50 text-rose-700 border-rose-200", amber: "bg-amber-50 text-amber-700 border-amber-200",
    green: "bg-emerald-50 text-emerald-700 border-emerald-200", slate: "bg-slate-100 text-slate-600 border-slate-200",
    blue: "bg-blue-50 text-blue-700 border-blue-200",
  };
  return <span className={`px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wide border ${map[tone]}`}>{children}</span>;
}

const itcBadge = (s: string) =>
  s === "INELIGIBLE_REVIEW" ? <Badge tone="red">Likely blocked</Badge>
  : s === "REVIEW" ? <Badge tone="amber">Review</Badge>
  : s === "NO_ITC" ? <Badge tone="slate">No GST</Badge>
  : <Badge tone="green">Eligible</Badge>;

const ewayBadge = (s: string) =>
  s === "MISSING" ? <Badge tone="red">Missing</Badge>
  : s === "PRESENT" ? <Badge tone="green">Present</Badge>
  : <Badge tone="slate">Not required</Badge>;

/** Grouped bar chart (purchases vs sales) with hover tooltips, pure SVG. */
function TrendChart({ months }: { months: Month[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 760, H = 280, padL = 64, padR = 16, padT = 16, padB = 36;
  const max = Math.max(1, ...months.flatMap((m) => [m.purchase_total, m.sales_total]));
  const step = months.length ? (W - padL - padR) / months.length : 1;
  const bw = Math.min(34, step / 2.6);
  const y = (v: number) => padT + (H - padT - padB) * (1 - v / max);
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label="Month-wise purchases and sales">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={W - padR} y1={y(max * t)} y2={y(max * t)} stroke="#e2e8f0" strokeDasharray={t === 0 ? "" : "3 3"} />
            <text x={padL - 8} y={y(max * t) + 3} textAnchor="end" fontSize="10" fill="#64748b">{compact(max * t)}</text>
          </g>
        ))}
        {months.map((m, i) => {
          const cx = padL + step * i + step / 2;
          return (
            <g key={m.month} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              <rect x={cx - step / 2} y={padT} width={step} height={H - padT - padB} fill={hover === i ? "#f1f5f9" : "transparent"} />
              <rect x={cx - bw - 1} y={y(m.purchase_total)} width={bw} height={Math.max(0, H - padB - y(m.purchase_total))} rx="2" fill="#2563eb" />
              <rect x={cx + 1} y={y(m.sales_total)} width={bw} height={Math.max(0, H - padB - y(m.sales_total))} rx="2" fill="#10b981" />
              <text x={cx} y={H - 14} textAnchor="middle" fontSize="10" fill="#475569">{m.label}</text>
            </g>
          );
        })}
      </svg>
      {hover !== null && months[hover] && (
        <div className="absolute top-2 right-2 bg-slate-900 text-white text-xs rounded-lg px-3 py-2 shadow-xl pointer-events-none">
          <p className="font-black mb-1">{months[hover].label}</p>
          <p>Purchases: {inr(months[hover].purchase_total)} ({months[hover].purchase_count})</p>
          <p>Sales: {inr(months[hover].sales_total)} ({months[hover].sales_count})</p>
        </div>
      )}
      <div className="flex gap-5 justify-center text-xs text-slate-600 mt-1">
        <span className="flex items-center gap-1.5"><i className="w-3 h-3 rounded-sm bg-blue-600 inline-block" /> Purchases</span>
        <span className="flex items-center gap-1.5"><i className="w-3 h-3 rounded-sm bg-emerald-500 inline-block" /> Sales</span>
      </div>
    </div>
  );
}

const TABS = [
  { id: "compliance", label: "Compliance Flags", icon: ShieldAlert },
  { id: "tds", label: "TDS Intelligence", icon: Landmark },
  { id: "categories", label: "Item Categories", icon: Tags },
  { id: "trends", label: "Monthly Trends", icon: TrendingUp },
] as const;

export default function InsightsPage() {
  const [engagementId, setEngagementId] = useState<number | null>(null);
  const [comp, setComp] = useState<Compliance | null>(null);
  const [trends, setTrends] = useState<Trends | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("compliance");
  const [filter, setFilter] = useState<"ALL" | "ITC" | "EWAY" | "DUPLICATE" | "ANOMALY" | "HIGH_VALUE">("ALL");

  useEffect(() => {
    (async () => {
      const stored = localStorage.getItem("engagementId");
      if (stored) return setEngagementId(parseInt(stored));
      try {
        const r = await fetch(`${API_BASE}/engagements/`);
        const d = r.ok ? await r.json() : [];
        if (d.length) setEngagementId(d[0].id);
      } catch { setError("Cannot reach the backend."); setLoading(false); }
    })();
  }, []);

  const load = async () => {
    if (!engagementId) return;
    setLoading(true); setError("");
    try {
      const [c, t] = await Promise.all([
        fetch(`${API_BASE}/insights/compliance/${engagementId}`),
        fetch(`${API_BASE}/insights/trends/${engagementId}`),
      ]);
      if (!c.ok || !t.ok) throw new Error("Request failed");
      setComp(await c.json()); setTrends(await t.json());
    } catch { setError("Could not load insights. Is the backend running?"); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, [engagementId]);

  const rows = useMemo(() => {
    if (!comp) return [];
    return filter === "ALL" ? comp.invoices.filter((r) => r.flags.length > 0) : comp.invoices.filter((r) => r.flags.includes(filter));
  }, [comp, filter]);

  const s = comp?.summary;
  const maxCat = Math.max(1, ...(s?.categories.map((c) => c.value) ?? [1]));

  return (
    <DashboardLayout>
      <div className="space-y-6 max-w-6xl mx-auto">
        <div className="flex justify-between items-end">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 border-b-4 border-blue-600 inline-block pb-1">Compliance Intelligence</h1>
            <p className="text-slate-500 mt-2">Automated ITC, e-way bill, TDS, duplicate and trend analysis across all extracted vouchers. Flags are indicators for CA review.</p>
          </div>
          <button onClick={load} className="flex items-center gap-2 px-4 py-2 border border-slate-300 rounded-md text-sm font-bold hover:bg-slate-50">
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} /> Refresh
          </button>
        </div>

        {error && <div className="audit-card border-rose-200 bg-rose-50 text-rose-700 font-bold">{error}</div>}
        {loading && !comp && <div className="flex justify-center py-20"><Loader2 className="animate-spin text-blue-600" size={32} /></div>}

        {s && (
          <>
            <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
              <Stat label="Vouchers" value={s.total_invoices} tone="text-slate-800" />
              <Stat label="ITC flagged" value={s.itc_flagged} tone={s.itc_flagged ? "text-amber-600" : "text-emerald-600"} />
              <Stat label="E-way missing" value={s.eway_missing} tone={s.eway_missing ? "text-rose-600" : "text-emerald-600"} />
              <Stat label="Duplicates" value={s.duplicates} tone={s.duplicates ? "text-rose-600" : "text-emerald-600"} />
              <Stat label="Price/qty anomalies" value={s.anomalies} tone={s.anomalies ? "text-amber-600" : "text-emerald-600"} />
              <Stat label="TDS to verify" value={s.tds_flags} tone={s.tds_flags ? "text-amber-600" : "text-emerald-600"} />
            </div>
            {s.itc_at_risk_amount > 0 && (
              <div className="audit-card bg-amber-50 border-amber-200 text-amber-800 font-bold">
                {inr(s.itc_at_risk_amount)} of GST on flagged invoices may be ineligible ITC — marked for CA review.
              </div>
            )}

            <div className="flex gap-1 border-b border-slate-200">
              {TABS.map((t) => (
                <button key={t.id} onClick={() => setTab(t.id)}
                  className={`flex items-center gap-2 px-4 py-2.5 text-sm font-bold border-b-2 -mb-px transition-colors ${tab === t.id ? "border-blue-600 text-blue-700" : "border-transparent text-slate-500 hover:text-slate-800"}`}>
                  <t.icon size={15} /> {t.label}
                </button>
              ))}
            </div>

            {tab === "compliance" && (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-2">
                  {([["ALL", "All flagged"], ["ITC", "ITC"], ["EWAY", "E-way bill"], ["DUPLICATE", "Duplicates"], ["ANOMALY", "Anomalies"], ["HIGH_VALUE", `High value (> ${compact(comp!.thresholds.high_value)})`]] as const).map(([k, l]) => (
                    <button key={k} onClick={() => setFilter(k)}
                      className={`px-3 py-1.5 rounded-full text-xs font-bold border ${filter === k ? "bg-blue-600 text-white border-blue-600" : "bg-white text-slate-600 border-slate-300 hover:bg-slate-50"}`}>{l}</button>
                  ))}
                </div>
                <div className="audit-card p-0 overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead><tr>
                      {["Invoice", "Vendor", "Category", "Value", "ITC", "E-way", "Findings"].map((h) => <th key={h} className="audit-table-header">{h}</th>)}
                    </tr></thead>
                    <tbody>
                      {rows.length === 0 && <tr><td colSpan={7} className="audit-table-cell text-center text-slate-400 py-10">No invoices match this filter.</td></tr>}
                      {rows.map((r) => (
                        <tr key={r.invoice_id} className="align-top hover:bg-slate-50">
                          <td className="audit-table-cell"><p className="font-bold text-slate-800">{r.invoice_number || "—"}</p><p className="text-slate-400">{r.invoice_date?.slice(0, 10)}</p></td>
                          <td className="audit-table-cell">{r.vendor_name || "—"}</td>
                          <td className="audit-table-cell">{r.category}</td>
                          <td className="audit-table-cell font-mono">{inr(r.total_value)}</td>
                          <td className="audit-table-cell">{itcBadge(r.itc_status)}</td>
                          <td className="audit-table-cell">{ewayBadge(r.eway_status)}</td>
                          <td className="audit-table-cell space-y-1 min-w-[260px]">
                            {r.itc_reason && r.flags.includes("ITC") && <p className="text-amber-700"><b>ITC:</b> {r.itc_reason}</p>}
                            {r.eway_status === "MISSING" && <p className="text-rose-700"><b>E-way:</b> {r.eway_required_reason} No e-way bill number found.</p>}
                            {r.duplicate_reason && <p className="text-rose-700 flex gap-1"><Copy size={12} className="mt-0.5 shrink-0" /> {r.duplicate_reason}</p>}
                            {r.anomalies.map((a, i) => <p key={i} className="text-amber-700">{a}</p>)}
                            {r.flags.includes("HIGH_VALUE") && <p className="text-slate-600"><Truck size={12} className="inline mr-1" />Large-value transaction ({inr(r.total_value)}).</p>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {tab === "tds" && (
              <div className="audit-card p-0 overflow-x-auto">
                <div className="px-4 py-3 text-xs text-slate-500 border-b border-slate-200">
                  Aggregated per vendor per financial year. The invoices don't show whether TDS was actually deducted — verify against books/26Q. 194Q applies only if the buyer's turnover exceeded ₹10 crore in the preceding year.
                </div>
                <table className="w-full text-xs">
                  <thead><tr>{["Vendor", "FY", "Section", "Aggregate value", "Threshold", "Indicative TDS", "Basis", "Status"].map((h) => <th key={h} className="audit-table-header">{h}</th>)}</tr></thead>
                  <tbody>
                    {comp!.tds.length === 0 && <tr><td colSpan={8} className="audit-table-cell text-center text-slate-400 py-10">No vendor crosses a TDS threshold yet.</td></tr>}
                    {comp!.tds.map((t, i) => (
                      <tr key={i} className="align-top hover:bg-slate-50">
                        <td className="audit-table-cell"><p className="font-bold">{t.vendor_name}</p><p className="text-slate-400 font-mono">{t.vendor_gstin}</p></td>
                        <td className="audit-table-cell">{t.fy}</td>
                        <td className="audit-table-cell"><Badge tone="blue">{t.section}</Badge></td>
                        <td className="audit-table-cell font-mono">{inr(t.aggregate_value)}</td>
                        <td className="audit-table-cell font-mono">{inr(t.threshold)}</td>
                        <td className="audit-table-cell font-mono">{inr(t.indicative_tds)}</td>
                        <td className="audit-table-cell min-w-[220px] text-slate-600">{t.basis}</td>
                        <td className="audit-table-cell">{t.status === "WATCH" ? <Badge tone="slate">Watch</Badge> : <Badge tone="amber">Verify deduction</Badge>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {tab === "categories" && (
              <div className="audit-card space-y-3">
                {s.categories.length === 0 && <p className="text-slate-400 text-center py-8">No extracted invoices yet.</p>}
                {s.categories.map((c) => (
                  <div key={c.category} className="flex items-center gap-3 text-xs">
                    <span className="w-52 font-bold text-slate-700 truncate">{c.category}</span>
                    <div className="flex-1 bg-slate-100 rounded h-5 overflow-hidden"><div className="h-full bg-blue-600 rounded" style={{ width: `${(c.value / maxCat) * 100}%` }} /></div>
                    <span className="w-28 text-right font-mono">{inr(c.value)}</span>
                    <span className="w-16 text-right text-slate-400">{c.count} inv.</span>
                  </div>
                ))}
              </div>
            )}

            {tab === "trends" && trends && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <Stat label="Total purchases" value={compact(trends.totals.purchase_total)} tone="text-blue-700" />
                  <Stat label="Total sales" value={compact(trends.totals.sales_total)} tone="text-emerald-600" />
                  <Stat label="Input GST (ITC)" value={compact(trends.totals.input_gst)} tone="text-slate-800" />
                  <Stat label="Output GST" value={compact(trends.totals.output_gst)} tone="text-slate-800" />
                </div>
                <div className="audit-card">
                  <h3 className="text-sm font-black uppercase tracking-wide text-slate-700 mb-3">Month-wise Purchases vs Sales</h3>
                  {trends.months.length === 0
                    ? <p className="text-slate-400 text-center py-10">No dated invoices or bills of sale extracted yet.</p>
                    : <TrendChart months={trends.months} />}
                  {(trends.undated.purchases > 0 || trends.undated.sales > 0) && (
                    <p className="text-xs text-amber-700 mt-2">{trends.undated.purchases} purchase and {trends.undated.sales} sales documents have no extractable date and are excluded.</p>
                  )}
                </div>
                {trends.months.length > 0 && (
                  <div className="audit-card p-0 overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead><tr>{["Month", "Purchases", "MoM", "Sales", "MoM", "Input GST", "Output GST", "Net GST payable"].map((h) => <th key={h} className="audit-table-header">{h}</th>)}</tr></thead>
                      <tbody>
                        {trends.months.map((m) => (
                          <tr key={m.month} className="hover:bg-slate-50">
                            <td className="audit-table-cell font-bold">{m.label}</td>
                            <td className="audit-table-cell font-mono">{inr(m.purchase_total)}</td>
                            <td className="audit-table-cell">{m.purchase_mom_pct === null ? "—" : `${m.purchase_mom_pct > 0 ? "+" : ""}${m.purchase_mom_pct}%`}</td>
                            <td className="audit-table-cell font-mono">{inr(m.sales_total)}</td>
                            <td className="audit-table-cell">{m.sales_mom_pct === null ? "—" : `${m.sales_mom_pct > 0 ? "+" : ""}${m.sales_mom_pct}%`}</td>
                            <td className="audit-table-cell font-mono">{inr(m.input_gst)}</td>
                            <td className="audit-table-cell font-mono">{inr(m.output_gst)}</td>
                            <td className={`audit-table-cell font-mono font-bold ${m.net_gst_payable < 0 ? "text-emerald-600" : "text-slate-800"}`}>{inr(m.net_gst_payable)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
