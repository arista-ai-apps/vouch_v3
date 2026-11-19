"use client";

import { Upload, CheckCircle, AlertCircle, Loader2, Eye, Trash2, X, RefreshCw, Sparkles, ThumbsUp, ChevronDown, ChevronUp, Settings, Check } from 'lucide-react';
import { Fragment, useState, useEffect, useRef } from 'react';
import { IndexCell, IdCell, PartyCell, NumCell, TextCell, Pill, PillCell, ActionsCell, inr, shortDate, matchTone, matchLabel } from '@/components/table-cells';

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:8000";
const API_BASE = `${BACKEND_URL}/api/v1`;

// ─── Types ────────────────────────────────────────────────────────────────────

interface HsnAlternative { hsn_cd: string; description: string; score: number; }
interface HsnRecommendation {
  item_description: string;
  recommended_hsn: string | null;
  recommended_hsn_description: string | null;
  confidence_score: number;
  status: 'AUTO' | 'REVIEW' | 'NEEDS_REVIEW';
  reasoning: string;
  top_alternatives: HsnAlternative[];
  accepted_hsn: string | null;
  reviewed_by: string | null;
}
interface TaxTypeMismatch {
  invoice_id: number;
  invoice_number: string | null;
  vendor_name: string | null;
  determined_supply_type: string;
  expected_tax_type: string;
  actual_tax_type: string;
  reason: string;
  suggestion: string;
  status: string;
  filename: string | null;
}
interface MissingHsnRow {
  file_id: number;
  filename: string;
  invoice_number: string | null;
  vendor_name: string | null;
  vendor_gstin: string | null;
  taxable_value: number | null;
  recommendation: HsnRecommendation | null;
}

// ─── Helper components ────────────────────────────────────────────────────────

function ConfidenceBadge({ status, score }: { status: string; score: number }) {
  const pct = Math.round((score || 0) * 100);
  if (status === 'AUTO') return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-emerald-100 text-emerald-700 border border-emerald-200">
      <CheckCircle size={10} /> AUTO · {pct}%
    </span>
  );
  if (status === 'REVIEW') return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-amber-100 text-amber-700 border border-amber-200">
      <AlertCircle size={10} /> REVIEW · {pct}%
    </span>
  );
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-rose-100 text-rose-700 border border-rose-200">
      <AlertCircle size={10} /> NEEDS REVIEW · {pct}%
    </span>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function VoucherInbox() {
  const [vouchers, setVouchers] = useState<any[]>([]);
  const [uploading, setUploading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [reconciling, setReconciling] = useState(false);
  const [reprocessingIds, setReprocessingIds] = useState<Set<number>>(new Set());
  const [engagementId, setEngagementId] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState<'all' | 'missing_data' | 'missing_hsn' | 'missing_eway' | 'tax_type_mismatch'>('all');
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Missing e-Way Bill logic
  const isServiceInvoice = (hsn: string | null) => hsn?.startsWith('99');
  const missingEwayRows = vouchers.filter(v => 
    (v.total_value || 0) > 50000 && 
    !isServiceInvoice(v.hsn_code) && 
    (!v.eway_bill_no || v.eway_bill_no.trim() === '')
  );

  // Missing HSN tab state
  const [missingHsnRows, setMissingHsnRows] = useState<MissingHsnRow[]>([]);
  const [hsnLoading, setHsnLoading] = useState(false);
  const [runningRecommendations, setRunningRecommendations] = useState(false);
  const [expandedRows, setExpandedRows] = useState<Set<number>>(new Set());
  const [acceptingIds, setAcceptingIds] = useState<Set<number>>(new Set());
  const [fileToDelete, setFileToDelete] = useState<number | null>(null);

  // Tax Type Mismatch tab state
  const [taxMismatchRows, setTaxMismatchRows] = useState<TaxTypeMismatch[]>([]);
  const [missingDataRows, setMissingDataRows] = useState<TaxTypeMismatch[]>([]);
  const [taxLoading, setTaxLoading] = useState(false);
  const [missingDataLoading, setMissingDataLoading] = useState(false);

  const [hsnFilter, setHsnFilter] = useState<'all' | 'auto' | 'review' | 'not_analysed'>('all');

  const [showColumnSettings, setShowColumnSettings] = useState(false);
  const [visibleColumns, setVisibleColumns] = useState<Set<string>>(new Set([
    'inv_number', 'hsn', 'inv_date', 'vendor_name', 'vendor_gstin', 
    'taxable_val', 'gst_total', 'total_value', 'match_status'
  ]));

  const allColumns = [
    { id: 'inv_number', label: 'Invoice Number' },
    { id: 'hsn', label: 'HSN' },
    { id: 'inv_date', label: 'Date' },
    { id: 'vendor_name', label: 'Vendor Name' },
    { id: 'vendor_gstin', label: 'Vendor GSTIN' },
    { id: 'buyer_name', label: 'Buyer Name' },
    { id: 'buyer_gstin', label: 'Buyer GSTIN' },
    { id: 'shipping_address', label: 'Shipping Address' },
    { id: 'billing_address', label: 'Billing Address' },
    { id: 'place_of_supply', label: 'Place of Supply' },
    { id: 'eway_bill_no', label: 'e-Way Bill' },
    { id: 'description_of_goods', label: 'Item Description' },
    { id: 'taxable_val', label: 'Taxable Value' },
    { id: 'discount', label: 'Discount' },
    { id: 'cgst_rate', label: 'CGST %' },
    { id: 'sgst_rate', label: 'SGST %' },
    { id: 'igst_rate', label: 'IGST %' },
    { id: 'gst_total', label: 'GST Amt (total)' },
    { id: 'cgst', label: 'CGST Amt' },
    { id: 'sgst', label: 'SGST Amt' },
    { id: 'igst', label: 'IGST Amt' },
    { id: 'total_value', label: 'Grand Total' },
    { id: 'match_status', label: 'Match Status' },
  ];

  const toggleColumn = (id: string) => {
    setVisibleColumns(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const visibleCount = visibleColumns.size + 2; // + index and actions

  // ─── Init engagement ────────────────────────────────────────────────────────
  useEffect(() => {
    const init = async () => {
      try {
        const storedId = localStorage.getItem('engagementId');
        if (storedId) { setEngagementId(parseInt(storedId)); return; }
        const resp = await fetch(`${API_BASE}/engagements/`);
        if (resp.ok) {
          const data = await resp.json();
          if (data && data.length > 0) setEngagementId(data[0].id);
        }
      } catch (err) { console.error("Failed to fetch engagements:", err); }
    };
    init();
  }, []);

  // ─── Fetch vouchers (All tab) ───────────────────────────────────────────────
  const fetchVouchers = async () => {
    if (!engagementId) return;
    try {
      const resp = await fetch(`${API_BASE}/files/${engagementId}`);
      if (resp.ok) setVouchers(await resp.json());
    } catch (err) { console.error("Failed to fetch vouchers:", err); }
    finally { setLoading(false); }
  };

  useEffect(() => { if (engagementId) fetchVouchers(); }, [engagementId]);

  useEffect(() => {
    if (!engagementId) return;
    const interval = setInterval(() => {
      const hasPending = vouchers.some(v => v.status === 'uploaded' || v.status === 'processing');
      if (hasPending) {
        fetchVouchers();
        fetchTaxMismatches();
        fetchMissingData();
      }
    }, 3000);
    return () => clearInterval(interval);
  }, [vouchers, engagementId]);

  // ─── Fetch missing HSN status ───────────────────────────────────────────────
  const fetchMissingHsn = async () => {
    if (!engagementId) return;
    setHsnLoading(true);
    try {
      const resp = await fetch(`${API_BASE}/hsn/status/${engagementId}`);
      if (resp.ok) setMissingHsnRows(await resp.json());
    } catch (err) { console.error("Failed to fetch HSN status:", err); }
    finally { setHsnLoading(false); }
  };

  useEffect(() => {
    if (engagementId) fetchMissingHsn();
  }, [engagementId]);

  // ─── Fetch Tax Type Mismatches ─────────────────────────────────────────────
  const fetchTaxMismatches = async () => {
    if (!engagementId) return;
    setTaxLoading(true);
    try {
      const resp = await fetch(`${API_BASE}/files/tax-mismatches/${engagementId}?status=MISMATCH`);
      if (resp.ok) setTaxMismatchRows(await resp.json());
    } catch (err) { console.error("Failed to fetch tax mismatches:", err); }
    finally { setTaxLoading(false); }
  };

  useEffect(() => {
    if (engagementId) fetchTaxMismatches();
  }, [engagementId]);

  // ─── Fetch Missing Data ────────────────────────────────────────────────────
  const fetchMissingData = async () => {
    if (!engagementId) return;
    setMissingDataLoading(true);
    try {
      const resp = await fetch(`${API_BASE}/files/tax-mismatches/${engagementId}?status=NEEDS_REVIEW`);
      if (resp.ok) setMissingDataRows(await resp.json());
    } catch (err) { console.error("Failed to fetch missing data:", err); }
    finally { setMissingDataLoading(false); }
  };

  useEffect(() => {
    if (engagementId) fetchMissingData();
  }, [engagementId]);

  // ─── Upload ─────────────────────────────────────────────────────────────────
  const handleUploadClick = () => fileInputRef.current?.click();

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setUploading(true);
    for (const file of Array.from(files)) {
      const formData = new FormData();
      formData.append("file", file);
      try {
        await fetch(`${API_BASE}/files/upload/${engagementId}`, { method: 'POST', body: formData });
      } catch (err) { console.error("Upload failed for", file.name, err); }
    }
    setUploading(false);
    fetchVouchers();
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  // ─── Actions (All tab) ──────────────────────────────────────────────────────
  const handleReprocess = async (fileId: number) => {
    setReprocessingIds(prev => new Set(prev).add(fileId));
    try {
      const resp = await fetch(`${API_BASE}/files/${fileId}/reprocess`, { method: 'POST' });
      if (resp.ok) {
        setVouchers(prev => prev.map(v => v.id === fileId ? { ...v, status: 'uploaded', match_status: null } : v));
        await fetchVouchers();
      }
    } catch (err) { console.error("Reprocess failed", err); }
    finally {
      setReprocessingIds(prev => { const n = new Set(prev); n.delete(fileId); return n; });
    }
  };

  const handleDeleteClick = (fileId: number) => setFileToDelete(fileId);

  const confirmDelete = async () => {
    if (!fileToDelete) return;
    try {
      const resp = await fetch(`${API_BASE}/files/${fileToDelete}`, { method: 'DELETE' });
      if (resp.ok) { setVouchers(prev => prev.filter(v => v.id !== fileToDelete)); }
      else { const e = await resp.json(); alert("Failed to delete: " + (e.detail || "Unknown error")); }
    } catch (err) { alert("Error connecting to server for deletion."); }
    finally { setFileToDelete(null); }
  };

  const handleRefreshReconciliation = async () => {
    if (!engagementId) return;
    setReconciling(true);
    try {
      await new Promise(r => setTimeout(r, 100));
      const resp = await fetch(`${API_BASE}/files/reconcile/${engagementId}`, { method: 'POST' });
      if (resp.ok) await fetchVouchers();
      else { const e = await resp.json(); alert("Failed to reconcile: " + (e.detail || "Unknown error")); }
    } catch (err) { alert("Error connecting to server."); }
    finally { setReconciling(false); }
  };

  // ─── HSN Recommendation actions ─────────────────────────────────────────────
  const handleRunRecommendations = async () => {
    if (!engagementId) return;
    setRunningRecommendations(true);
    try {
      await fetch(`${API_BASE}/hsn/recommend/${engagementId}`, { method: 'POST' });
      // Poll until recommendations appear — recheck after 8 seconds
      setTimeout(async () => {
        await fetchMissingHsn();
        setRunningRecommendations(false);
      }, 8000);
    } catch (err) {
      console.error("Failed to trigger HSN recommendations:", err);
      setRunningRecommendations(false);
    }
  };

  const handleRunSingleRecommendation = async (fileId: number) => {
    setAcceptingIds(prev => new Set(prev).add(fileId));
    try {
      await fetch(`${API_BASE}/hsn/recommend/single/${fileId}`, { method: 'POST' });
      setTimeout(async () => {
        await fetchMissingHsn();
        setAcceptingIds(prev => { const n = new Set(prev); n.delete(fileId); return n; });
      }, 6000);
    } catch (err) {
      console.error("Failed single HSN recommendation:", err);
      setAcceptingIds(prev => { const n = new Set(prev); n.delete(fileId); return n; });
    }
  };

  const handleAcceptHsn = async (fileId: number, hsnCode: string) => {
    setAcceptingIds(prev => new Set(prev).add(fileId));
    try {
      const resp = await fetch(`${API_BASE}/hsn/accept/${fileId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hsn_code: hsnCode, reviewed_by: 'reviewer' }),
      });
      if (resp.ok) {
        // Remove from missing HSN list and refresh main vouchers
        setMissingHsnRows(prev => prev.filter(r => r.file_id !== fileId));
        await fetchVouchers();
      } else {
        const e = await resp.json();
        alert("Failed to accept HSN: " + (e.detail || "Unknown error"));
      }
    } catch (err) { alert("Error connecting to server."); }
    finally { setAcceptingIds(prev => { const n = new Set(prev); n.delete(fileId); return n; }); }
  };

  const toggleExpand = (fileId: number) => {
    setExpandedRows(prev => {
      const n = new Set(prev);
      if (n.has(fileId)) n.delete(fileId); else n.add(fileId);
      return n;
    });
  };

  // ─── Derived state ──────────────────────────────────────────────────────────
  const isMissingHsn = (hsn: any) => !hsn || hsn === 'null' || hsn === 'None' || hsn === 'missing' || hsn === '0000';
  
  const filteredVouchers = vouchers.filter(v => activeTab === 'all' || isMissingHsn(v.hsn_code));
  const missingHsnCount = vouchers.filter(v => v.status === 'extracted' && isMissingHsn(v.hsn_code)).length;

  // ─── Main table columns (driven by the column manager) ───────────────────────
  const vc = visibleColumns;
  const gstOf = (v: any) => (v.cgst || 0) + (v.sgst || 0) + (v.igst || 0);
  const tableCols: { id: string; label: string; right?: boolean; show?: boolean; cell: (v: any) => React.ReactNode }[] = [
    { id: 'inv_number', label: 'Invoice', show: vc.has('inv_number'), cell: (v: any) => <IdCell id={v.invoice_number} sub={vc.has('inv_date') ? (shortDate(v.invoice_date) || 'No date') : undefined} /> },
    { id: 'inv_date', label: 'Date', show: vc.has('inv_date') && !vc.has('inv_number'), cell: (v: any) => <TextCell>{shortDate(v.invoice_date) || '—'}</TextCell> },
    { id: 'hsn', label: 'HSN', show: vc.has('hsn'), cell: (v: any) => !isMissingHsn(v.hsn_code) ? <TextCell mono>{v.hsn_code}</TextCell> : <PillCell tone="danger">Missing</PillCell> },
    { id: 'vendor_name', label: 'Vendor', show: vc.has('vendor_name'), cell: (v: any) => <PartyCell name={v.vendor_name} sub={vc.has('vendor_gstin') ? v.vendor_gstin : undefined} /> },
    { id: 'vendor_gstin', label: 'Vendor GSTIN', show: vc.has('vendor_gstin') && !vc.has('vendor_name'), cell: (v: any) => <TextCell mono>{v.vendor_gstin || '—'}</TextCell> },
    { id: 'buyer_name', label: 'Buyer', show: vc.has('buyer_name'), cell: (v: any) => <PartyCell name={v.buyer_name} sub={vc.has('buyer_gstin') ? v.buyer_gstin : undefined} /> },
    { id: 'buyer_gstin', label: 'Buyer GSTIN', show: vc.has('buyer_gstin') && !vc.has('buyer_name'), cell: (v: any) => <TextCell mono>{v.buyer_gstin || '—'}</TextCell> },
    { id: 'shipping_address', label: 'Shipping Address', show: vc.has('shipping_address'), cell: (v: any) => <TextCell wrap>{v.shipping_address || '—'}</TextCell> },
    { id: 'billing_address', label: 'Billing Address', show: vc.has('billing_address'), cell: (v: any) => <TextCell wrap>{v.billing_address || '—'}</TextCell> },
    { id: 'place_of_supply', label: 'Place of Supply', show: vc.has('place_of_supply'), cell: (v: any) => <TextCell>{v.place_of_supply || '—'}</TextCell> },
    { id: 'eway_bill_no', label: 'e-Way Bill', show: vc.has('eway_bill_no'), cell: (v: any) => <TextCell mono>{v.eway_bill_no || '—'}</TextCell> },
    { id: 'description_of_goods', label: 'Item Description', show: vc.has('description_of_goods'), cell: (v: any) => <TextCell wrap>{v.description_of_goods || '—'}</TextCell> },
    { id: 'taxable_val', label: 'Taxable', right: true, show: vc.has('taxable_val'), cell: (v: any) => <NumCell value={inr(v.taxable_value)} sub={vc.has('gst_total') && gstOf(v) > 0 ? `GST ${inr(gstOf(v))}` : undefined} /> },
    { id: 'gst_total', label: 'GST', right: true, show: vc.has('gst_total') && !vc.has('taxable_val'), cell: (v: any) => <NumCell value={gstOf(v) ? inr(gstOf(v)) : '—'} /> },
    { id: 'discount', label: 'Discount', right: true, show: vc.has('discount'), cell: (v: any) => <NumCell value={v.discount ? `-${inr(v.discount)}` : '—'} /> },
    { id: 'cgst_rate', label: 'CGST %', right: true, show: vc.has('cgst_rate'), cell: (v: any) => <NumCell value={v.cgst_rate ? `${v.cgst_rate}%` : '—'} /> },
    { id: 'sgst_rate', label: 'SGST %', right: true, show: vc.has('sgst_rate'), cell: (v: any) => <NumCell value={v.sgst_rate ? `${v.sgst_rate}%` : '—'} /> },
    { id: 'igst_rate', label: 'IGST %', right: true, show: vc.has('igst_rate'), cell: (v: any) => <NumCell value={v.igst_rate ? `${v.igst_rate}%` : '—'} /> },
    { id: 'cgst', label: 'CGST', right: true, show: vc.has('cgst'), cell: (v: any) => <NumCell value={v.cgst ? inr(v.cgst) : '—'} /> },
    { id: 'sgst', label: 'SGST', right: true, show: vc.has('sgst'), cell: (v: any) => <NumCell value={v.sgst ? inr(v.sgst) : '—'} /> },
    { id: 'igst', label: 'IGST', right: true, show: vc.has('igst'), cell: (v: any) => <NumCell value={v.igst ? inr(v.igst) : '—'} /> },
    { id: 'total_value', label: 'Grand Total', right: true, show: vc.has('total_value'), cell: (v: any) => <NumCell strong value={inr(v.total_value)} /> },
    {
      id: 'match_status', label: 'Match Status', show: vc.has('match_status'),
      cell: (v: any) => v.match_status
        ? <PillCell tone={matchTone(v.match_status)} icon={v.match_status === 'matched' ? <CheckCircle size={11} /> : <AlertCircle size={11} />}>{matchLabel(v.match_status)}</PillCell>
        : v.status === 'failed'
          ? <PillCell tone="danger" icon={<AlertCircle size={11} />}>Extraction failed</PillCell>
          : <PillCell tone="neutral" icon={<Loader2 size={11} className="animate-spin" />}>Processing</PillCell>,
    },
  ].filter((c: any) => c.show);

  // ─── Render ─────────────────────────────────────────────────────────────────
  return (
    <>
      <div className="space-y-6">
        <div className="flex flex-col items-center gap-4 rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm sm:flex-row sm:justify-between sm:text-left">
          <div>
            <h1 className="text-[2rem] leading-[1.08] text-foreground sm:text-[2.6rem]">Voucher Inbox</h1>
            <p className="text-slate-500 text-sm">Manage and review purchase vouchers for this engagement.</p>
          </div>

          <div className="flex items-center gap-3">
            <input 
              type="file" 
              multiple 
              accept=".pdf" 
              ref={fileInputRef} 
              onChange={handleFileChange} 
              className="hidden" 
            />
            <button
              onClick={handleUploadClick}
              disabled={uploading}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-sm transition-all shadow-sm ${
                uploading 
                  ? 'bg-slate-100 text-slate-400 cursor-not-allowed' 
                  : 'bg-blue-600 text-white hover:bg-blue-700 active:scale-95 shadow-blue-200'
              }`}
            >
              {uploading ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  <span>Uploading...</span>
                </>
              ) : (
                <>
                  <Upload size={16} />
                  <span>Upload Vouchers</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Tabs + Actions Bar */}
        <div className="flex flex-col items-center gap-3 border-b border-slate-200 pb-3 lg:flex-row lg:items-center lg:justify-between lg:pb-1">
          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 sm:gap-x-6 lg:justify-start">
            <button
              onClick={() => setActiveTab('all')}
              className={`shrink-0 whitespace-nowrap text-sm pb-2 px-1 transition-all ${activeTab === 'all' ? 'font-bold text-blue-600 border-b-2 border-blue-600' : 'font-medium text-slate-500 hover:text-slate-700'}`}
            >
              All Vouchers
            </button>
            <button
               onClick={() => setActiveTab('missing_data')}
               className={`shrink-0 whitespace-nowrap text-sm pb-2 px-1 transition-all flex items-center gap-2 ${activeTab === 'missing_data' ? 'font-bold text-blue-600 border-b-2 border-blue-600' : 'font-medium text-slate-500 hover:text-slate-700'}`}
            >
              Missing Data
              {missingDataRows.length > 0 && (
                <span className="bg-amber-500 text-white text-[9px] font-black px-1.5 py-0.5 rounded-full">{missingDataRows.length}</span>
              )}
            </button>
            <button
              onClick={() => setActiveTab('missing_hsn')}
              className={`shrink-0 whitespace-nowrap text-sm pb-2 px-1 transition-all flex items-center gap-2 ${activeTab === 'missing_hsn' ? 'font-bold text-blue-600 border-b-2 border-blue-600' : 'font-medium text-slate-500 hover:text-slate-700'}`}
            >
              Missing HSN
              {missingHsnCount > 0 && (
                <span className="bg-rose-500 text-white text-[9px] font-black px-1.5 py-0.5 rounded-full">{missingHsnCount}</span>
              )}
            </button>
            <button
              onClick={() => setActiveTab('missing_eway')}
              className={`shrink-0 whitespace-nowrap text-sm pb-2 px-1 transition-all flex items-center gap-2 ${activeTab === 'missing_eway' ? 'font-bold text-blue-600 border-b-2 border-blue-600' : 'font-medium text-slate-500 hover:text-slate-700'}`}
            >
              Missing Eway Bill
              {missingEwayRows.length > 0 && (
                <span className="bg-orange-500 text-white text-[9px] font-black px-1.5 py-0.5 rounded-full">{missingEwayRows.length}</span>
              )}
            </button>
            <button
              onClick={() => setActiveTab('tax_type_mismatch')}
              className={`shrink-0 whitespace-nowrap text-sm pb-2 px-1 transition-all flex items-center gap-2 ${activeTab === 'tax_type_mismatch' ? 'font-bold text-blue-600 border-b-2 border-blue-600' : 'font-medium text-slate-500 hover:text-slate-700'}`}
            >
              Tax Type Mismatch
              {taxMismatchRows.length > 0 && (
                <span className="bg-rose-500 text-white text-[9px] font-black px-1.5 py-0.5 rounded-full">{taxMismatchRows.length}</span>
              )}
            </button>
          </div>
          {activeTab === 'all' && (
            <div className="relative flex flex-wrap items-center justify-center gap-2 lg:justify-end">
              <button
                onClick={handleRefreshReconciliation}
                disabled={reconciling}
                className="flex items-center gap-2 text-xs font-bold bg-amber-100 text-amber-700 px-3 py-1.5 rounded-lg hover:bg-amber-200 transition-colors disabled:opacity-50"
              >
                {reconciling ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
                {reconciling ? 'Reconciling...' : 'Refresh Reconciliation'}
              </button>
              
              <button
                onClick={() => setShowColumnSettings(!showColumnSettings)}
                className={`p-1.5 rounded-lg border transition-all ${showColumnSettings ? 'bg-slate-100 border-slate-300 text-slate-800' : 'bg-white border-slate-200 text-slate-500 hover:text-slate-700 hover:border-slate-300'}`}
                title="Table Settings"
              >
                <Settings size={16} />
              </button>

              {showColumnSettings && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setShowColumnSettings(false)} />
                  <div className="absolute right-0 top-full mt-2 w-56 bg-white border border-slate-200 rounded-xl shadow-xl z-20 overflow-hidden transform origin-top-right animate-in fade-in zoom-in duration-100">
                    <div className="px-4 py-3 border-b border-slate-100 bg-slate-50/50">
                      <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Manage Columns</p>
                    </div>
                    <div className="p-2 max-h-80 overflow-y-auto">
                      {allColumns.map(col => (
                        <button
                          key={col.id}
                          onClick={() => toggleColumn(col.id)}
                          className="w-full flex items-center justify-between px-3 py-2 rounded-lg hover:bg-slate-50 transition-colors group"
                        >
                          <span className={`text-[11px] font-medium ${visibleColumns.has(col.id) ? 'text-slate-700' : 'text-slate-400 font-normal line-through'}`}>
                            {col.label}
                          </span>
                          <div className={`w-4 h-4 rounded border transition-all flex items-center justify-center ${visibleColumns.has(col.id) ? 'bg-blue-600 border-blue-600' : 'border-slate-300 bg-white'}`}>
                            {visibleColumns.has(col.id) && <Check size={10} className="text-white" />}
                          </div>
                        </button>
                      ))}
                    </div>
                    <div className="p-2 border-t border-slate-100">
                      <button 
                        onClick={() => setVisibleColumns(new Set(allColumns.map(c => c.id)))}
                        className="w-full py-1.5 text-[10px] font-bold text-blue-600 hover:bg-blue-50 rounded-md transition-colors"
                      >
                        Reset to Default
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
          {activeTab === 'missing_hsn' && (
            <button
              onClick={handleRunRecommendations}
              disabled={runningRecommendations || missingHsnRows.length === 0}
              className="flex items-center gap-2 text-xs font-bold bg-violet-100 text-violet-700 px-3 py-1.5 rounded-lg hover:bg-violet-200 transition-colors disabled:opacity-50"
            >
              {runningRecommendations ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
              {runningRecommendations ? 'AI Running...' : 'Run HSN Recommendations'}
            </button>
          )}
        </div>

        {/* ── ALL VOUCHERS TABLE ─────────────────────────────────────────────── */}
        {activeTab === 'all' && (<>
          {/* phone: one card per voucher */}
          <div className="grid gap-3 sm:grid-cols-2 xl:hidden">
            {loading ? (
              <div className="py-16 text-center"><Loader2 className="animate-spin mx-auto text-slate-400" /></div>
            ) : filteredVouchers.length === 0 ? (
              <div className="audit-card py-12 text-center text-slate-400 italic">No vouchers uploaded yet.</div>
            ) : filteredVouchers.map((v) => (
              <div key={v.id} className="audit-card space-y-3 text-center">
                <div className="flex flex-col items-center gap-1">
                  <div className="min-w-0">
                    <p className="font-mono text-xs uppercase text-slate-500">{v.invoice_number || v.filename}</p>
                    <p className="mt-0.5 truncate font-bold text-slate-900">{v.vendor_name || '—'}</p>
                  </div>
                  <p className="shrink-0 text-lg font-black text-slate-900">{v.total_value ? `₹${v.total_value.toLocaleString('en-IN')}` : '—'}</p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-slate-500">
                  <span>{v.invoice_date ? new Date(v.invoice_date).toLocaleDateString('en-IN') : 'No date'}</span>
                  <span className="font-mono">HSN {!isMissingHsn(v.hsn_code) ? v.hsn_code : <span className="text-rose-500">missing</span>}</span>
                  {v.taxable_value ? <span>Taxable ₹{v.taxable_value.toLocaleString('en-IN')}</span> : null}
                </div>
                <div className="flex flex-col items-center gap-3 border-t border-slate-100 pt-3">
                  <div className="min-w-0">
                    {v.match_status ? (
                      <Pill tone={matchTone(v.match_status)}>{matchLabel(v.match_status)}</Pill>
                    ) : v.status === 'failed' ? (
                      <Pill tone="danger">Extraction failed</Pill>
                    ) : (
                      <Pill tone="neutral" icon={<Loader2 size={11} className="animate-spin" />}>Processing</Pill>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <a href={`${BACKEND_URL}/storage/${engagementId}/${v.filename}`} target="_blank" className="p-2 rounded hover:bg-slate-200 text-slate-600" title="View PDF"><Eye size={16} /></a>
                    <button onClick={() => handleReprocess(v.id)} className="p-2 rounded hover:bg-blue-50 text-slate-400 hover:text-blue-600" title="Reprocess"><RefreshCw size={16} /></button>
                    <button onClick={() => handleDeleteClick(v.id)} className="p-2 rounded hover:bg-rose-50 text-slate-400 hover:text-rose-600" title="Delete"><Trash2 size={16} /></button>
                  </div>
                </div>
              </div>
            ))}
          </div>
          {/* tablet / desktop: full table */}
          <div className="hidden xl:block audit-card p-0 overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  <th className="audit-table-header text-center">#</th>
                  {tableCols.map(c => <th key={c.id} className={`audit-table-header${c.right ? ' text-right' : ''}`}>{c.label}</th>)}
                  <th className="audit-table-header text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={tableCols.length + 2} className="py-20 text-center"><Loader2 className="animate-spin mx-auto text-slate-400" /></td></tr>
                ) : filteredVouchers.length === 0 ? (
                  <tr><td colSpan={tableCols.length + 2} className="py-20 text-center text-slate-400 italic font-medium text-sm">No vouchers uploaded yet.</td></tr>
                ) : filteredVouchers.map((v, i) => (
                  <tr key={v.id}>
                    <IndexCell n={i + 1} />
                    {tableCols.map(c => <Fragment key={c.id}>{c.cell(v)}</Fragment>)}
                    <ActionsCell>
                      {(reconciling || reprocessingIds.has(v.id)) ? (
                        <span className="flex items-center gap-2 text-xs font-bold text-blue-600">
                          <Loader2 size={14} className="animate-spin" /> {reprocessingIds.has(v.id) ? 'Processing…' : 'Reconciling…'}
                        </span>
                      ) : (
                        <>
                          <a href={`${BACKEND_URL}/storage/${engagementId}/${v.filename}`} target="_blank" title="View PDF"><Eye size={16} /></a>
                          <button onClick={() => handleReprocess(v.id)} title="Reprocess"><RefreshCw size={16} /></button>
                          <button className="danger" onClick={() => handleDeleteClick(v.id)} title="Delete"><Trash2 size={16} /></button>
                        </>
                      )}
                    </ActionsCell>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>)}

        {/* ── MISSING HSN TAB ───────────────────────────────────────────────── */}
        {activeTab === 'missing_hsn' && (
          <div className="space-y-3">
            {hsnLoading ? (
              <div className="py-24 text-center"><Loader2 className="animate-spin mx-auto text-slate-400" /></div>
            ) : missingHsnRows.length === 0 ? (
              <div className="audit-card py-20 text-center text-slate-400">
                <CheckCircle size={40} className="mx-auto mb-3 text-emerald-400" />
                <p className="font-bold text-slate-600">All vouchers have HSN codes!</p>
                <p className="text-sm mt-1">No missing HSN entries for this engagement.</p>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-[13px] font-medium text-slate-500">
                  <button onClick={() => setHsnFilter('all')} className={`hover:text-slate-800 ${hsnFilter === 'all' ? 'font-bold text-slate-900 border-b border-slate-900' : ''}`}>
                    {missingHsnRows.length} voucher{missingHsnRows.length !== 1 ? 's' : ''} missing HSN
                  </button>
                  <span>·</span>
                  <button onClick={() => setHsnFilter('auto')} className={`text-emerald-600 hover:text-emerald-800 ${hsnFilter === 'auto' ? 'font-bold border-b border-emerald-600' : ''}`}>
                    {missingHsnRows.filter(r => r.recommendation?.status === 'AUTO').length} auto-ready
                  </button>
                  <span>·</span>
                  <button onClick={() => setHsnFilter('review')} className={`text-amber-600 hover:text-amber-800 ${hsnFilter === 'review' ? 'font-bold border-b border-amber-600' : ''}`}>
                    {missingHsnRows.filter(r => r.recommendation?.status === 'REVIEW' || r.recommendation?.status === 'NEEDS_REVIEW').length} need review
                  </button>
                  <span>·</span>
                  <button onClick={() => setHsnFilter('not_analysed')} className={`text-rose-600 hover:text-rose-800 ${hsnFilter === 'not_analysed' ? 'font-bold border-b border-rose-600' : ''}`}>
                    {missingHsnRows.filter(r => !r.recommendation).length} not yet analysed
                  </button>
                </div>

                <div className="audit-card p-0 overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr>
                        <th className="audit-table-header text-center">#</th>
                        <th className="audit-table-header">Invoice</th>
                        <th className="audit-table-header">Vendor</th>
                        <th className="audit-table-header text-right">Taxable</th>
                        <th className="audit-table-header">Recommended HSN</th>
                        <th className="audit-table-header">Confidence</th>
                        <th className="audit-table-header text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {missingHsnRows.filter(row => {
                        if (hsnFilter === 'auto') return row.recommendation?.status === 'AUTO';
                        if (hsnFilter === 'review') return row.recommendation?.status === 'REVIEW' || row.recommendation?.status === 'NEEDS_REVIEW';
                        if (hsnFilter === 'not_analysed') return !row.recommendation;
                        return true;
                      }).map((row, i) => {
                        const rec = row.recommendation;
                        const isExpanded = expandedRows.has(row.file_id);
                        const isProcessing = acceptingIds.has(row.file_id);
                        const pct = Math.round((rec?.confidence_score || 0) * 100);
                        return (
                          <Fragment key={row.file_id}>
                            <tr>
                              <IndexCell n={i + 1} />
                              <IdCell id={row.invoice_number || row.filename} />
                              <PartyCell name={row.vendor_name || 'Unknown vendor'} sub={row.vendor_gstin} />
                              <NumCell value={inr(row.taxable_value)} />
                              <td className="audit-table-cell">
                                {rec?.recommended_hsn ? (
                                  <>
                                    <p className="cell-id" style={{ fontWeight: 700 }}>{rec.recommended_hsn}</p>
                                    <p className="cell-sub">{rec.recommended_hsn_description || ''}</p>
                                  </>
                                ) : <p className="cell-text">No recommendation yet</p>}
                              </td>
                              {rec?.accepted_hsn ? (
                                <PillCell tone="success" icon={<CheckCircle size={11} />}>Accepted {rec.accepted_hsn}</PillCell>
                              ) : rec ? (
                                <PillCell tone={rec.status === 'AUTO' ? 'success' : rec.status === 'REVIEW' ? 'warning' : 'danger'} icon={rec.status === 'AUTO' ? <CheckCircle size={11} /> : <AlertCircle size={11} />}>
                                  {rec.status === 'NEEDS_REVIEW' ? 'Needs review' : rec.status === 'AUTO' ? 'Auto' : 'Review'} · {pct}%
                                </PillCell>
                              ) : <PillCell tone="neutral">Not analysed</PillCell>}
                              <ActionsCell>
                                {rec?.recommended_hsn && !rec.accepted_hsn && (
                                  <button className="row-btn" onClick={() => handleAcceptHsn(row.file_id, rec.recommended_hsn!)} disabled={isProcessing}>
                                    {isProcessing ? <Loader2 size={13} className="animate-spin" /> : <ThumbsUp size={13} />} Accept
                                  </button>
                                )}
                                <button onClick={() => handleRunSingleRecommendation(row.file_id)} disabled={isProcessing} title="Run AI recommendation">
                                  {isProcessing ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
                                </button>
                                {rec?.top_alternatives && rec.top_alternatives.length > 0 && (
                                  <button onClick={() => toggleExpand(row.file_id)} title={isExpanded ? 'Hide alternatives' : 'Show alternatives'}>
                                    {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                                  </button>
                                )}
                              </ActionsCell>
                            </tr>
                            {isExpanded && rec?.top_alternatives && rec.top_alternatives.length > 0 && (
                              <tr>
                                <td colSpan={7} className="!block bg-slate-50/60">
                                  {rec.reasoning && <p className="cell-sub mb-3">{rec.reasoning}</p>}
                                  <p className="eyebrow mb-2" style={{ color: 'var(--muted-foreground)' }}>Top alternatives</p>
                                  <div className="grid gap-2 sm:grid-cols-2">
                                    {rec.top_alternatives.map((alt, idx) => (
                                      <div key={idx} className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-3 py-2">
                                        <div className="min-w-0">
                                          <p className="cell-id" style={{ fontWeight: 700 }}>{alt.hsn_cd}</p>
                                          <p className="cell-sub">{alt.description}</p>
                                        </div>
                                        <div className="flex shrink-0 items-center gap-3">
                                          <span className="cell-sub mono">{Math.round((alt.score || 0) * 100)}%</span>
                                          <button className="row-btn" onClick={() => handleAcceptHsn(row.file_id, alt.hsn_cd)} disabled={isProcessing}>Use this</button>
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                </td>
                              </tr>
                            )}
                          </Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        )}

        {/* ── MISSING EWAY BILL TAB ───────────────────────────────────────────── */}
        {activeTab === 'missing_eway' && (
          <div className="space-y-4">
            <div className="bg-orange-50/50 border border-orange-100 rounded-xl p-4 flex items-start gap-3">
              <div className="bg-orange-100 p-2 rounded-lg text-orange-600 mt-0.5"><AlertCircle size={20} /></div>
              <div>
                <h4 className="text-sm font-bold text-orange-800">Compliance Audit: Missing e-Way Bills</h4>
                <p className="text-[13px] text-orange-700 leading-relaxed mt-0.5">
                  Showing invoices where <strong>Value &gt; ₹50,000</strong> and <strong>Type is Goods</strong> (Non-Service) but no e-Way bill number was found.
                  Invoices for Services (SAC starting with 99) are excluded from this requirement.
                </p>
              </div>
            </div>

            <div className="audit-card p-0 overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr>
                    <th className="audit-table-header text-center">#</th>
                    <th className="audit-table-header">Invoice</th>
                    <th className="audit-table-header">Vendor</th>
                    <th className="audit-table-header">HSN / SAC</th>
                    <th className="audit-table-header text-right">Invoice Value</th>
                    <th className="audit-table-header">e-Way Status</th>
                    <th className="audit-table-header text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {missingEwayRows.length === 0 ? (
                    <tr><td colSpan={7} className="py-20 text-center text-slate-400 font-medium text-sm">No missing e-way bills detected. Excellent compliance!</td></tr>
                  ) : missingEwayRows.map((v, i) => (
                    <tr key={v.id}>
                      <IndexCell n={i + 1} />
                      <IdCell id={v.invoice_number} sub={shortDate(v.invoice_date)} />
                      <PartyCell name={v.vendor_name} sub={v.vendor_gstin} />
                      <TextCell mono>{v.hsn_code || '—'}</TextCell>
                      <NumCell strong value={inr(v.total_value)} />
                      <PillCell tone="danger" icon={<AlertCircle size={11} />}>Missing e-Way</PillCell>
                      <ActionsCell>
                        <a href={`${BACKEND_URL}/storage/${engagementId}/${v.filename}`} target="_blank" title="View PDF"><Eye size={16} /></a>
                        <button onClick={() => handleReprocess(v.id)} title="Reprocess"><RefreshCw size={16} /></button>
                      </ActionsCell>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ── MISSING DATA TAB ─────────────────────────────────────────────── */}
        {activeTab === 'missing_data' && (
          <div className="audit-card p-0 overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  <th className="audit-table-header text-center">#</th>
                  <th className="audit-table-header">Invoice</th>
                  <th className="audit-table-header">Vendor</th>
                  <th className="audit-table-header">Status</th>
                  <th className="audit-table-header">Missing Info</th>
                  <th className="audit-table-header">Suggestion</th>
                  <th className="audit-table-header text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {missingDataLoading ? (
                  <tr><td colSpan={7} className="py-20 text-center"><Loader2 className="animate-spin mx-auto text-slate-400" /></td></tr>
                ) : missingDataRows.length === 0 ? (
                  <tr><td colSpan={7} className="py-20 text-center text-slate-400 font-medium text-sm">No vouchers with missing data found.</td></tr>
                ) : missingDataRows.map((row, i) => (
                  <tr key={row.invoice_id}>
                    <IndexCell n={i + 1} />
                    <IdCell id={row.invoice_number} />
                    <PartyCell name={row.vendor_name} />
                    <PillCell tone="warning" icon={<AlertCircle size={11} />}>Needs review</PillCell>
                    <TextCell wrap>{row.reason.replace('Insufficient data to determine supply type. Missing: ', '')}</TextCell>
                    <TextCell wrap>{row.suggestion || '—'}</TextCell>
                    <ActionsCell>
                      <a href={`${BACKEND_URL}/storage/${engagementId}/${row.filename}`} target="_blank" title="View PDF"><Eye size={16} /></a>
                    </ActionsCell>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* ── TAX TYPE MISMATCH TAB ─────────────────────────────────────────── */}
        {activeTab === 'tax_type_mismatch' && (
          <div className="audit-card p-0 overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  <th className="audit-table-header text-center">#</th>
                  <th className="audit-table-header">Invoice</th>
                  <th className="audit-table-header">Vendor</th>
                  <th className="audit-table-header">Expected Tax</th>
                  <th className="audit-table-header">Status</th>
                  <th className="audit-table-header">Reason &amp; Fix</th>
                  <th className="audit-table-header text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {taxLoading ? (
                  <tr><td colSpan={7} className="py-20 text-center"><Loader2 className="animate-spin mx-auto text-slate-400" /></td></tr>
                ) : taxMismatchRows.length === 0 ? (
                  <tr><td colSpan={7} className="py-20 text-center text-slate-400 font-medium text-sm">No tax type mismatches detected.</td></tr>
                ) : taxMismatchRows.map((row, i) => (
                  <tr key={row.invoice_id}>
                    <IndexCell n={i + 1} />
                    <IdCell id={row.invoice_number} />
                    <PartyCell name={row.vendor_name} />
                    <td className="audit-table-cell">
                      <p className="cell-name">{row.expected_tax_type}</p>
                      <p className="cell-sub">charged {row.actual_tax_type}</p>
                    </td>
                    <td className="audit-table-cell">
                      <Pill tone={row.status === 'MISMATCH' ? 'danger' : 'warning'} icon={<AlertCircle size={11} />}>{row.status.replace('_', ' ')}</Pill>
                      <p className="cell-sub capitalize">{row.determined_supply_type.replace('_', ' ').toLowerCase()}</p>
                    </td>
                    <td className="audit-table-cell">
                      <p className="cell-text wrap">{row.reason}</p>
                      {row.suggestion ? <p className="cell-sub">{row.suggestion}</p> : null}
                    </td>
                    <ActionsCell>
                      <a href={`${BACKEND_URL}/storage/${engagementId}/${row.filename}`} target="_blank" title="View PDF"><Eye size={16} /></a>
                    </ActionsCell>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Delete Confirmation Modal */}
      {fileToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="p-6">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-3">
                  <div className="bg-rose-100 p-2 rounded-full text-rose-600"><AlertCircle size={24} /></div>
                  <h3 className="text-xl font-bold text-slate-900">Delete Invoice</h3>
                </div>
                <button onClick={() => setFileToDelete(null)} className="text-slate-400 hover:text-slate-600 p-1 rounded hover:bg-slate-100">
                  <X size={20} />
                </button>
              </div>
              <p className="text-slate-600">Are you sure you want to permanently delete this invoice? This will remove the PDF and all extraction data. This cannot be undone.</p>
            </div>
            <div className="bg-slate-50 px-6 py-4 flex items-center justify-end gap-3 border-t border-slate-100">
              <button onClick={() => setFileToDelete(null)}
                className="px-4 py-2 text-sm font-bold text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors">
                Cancel
              </button>
              <button onClick={confirmDelete}
                className="px-4 py-2 text-sm font-bold text-white bg-rose-600 rounded-lg hover:bg-rose-700 shadow-md transition-colors flex items-center gap-2">
                <Trash2 size={16} /> Yes, Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
