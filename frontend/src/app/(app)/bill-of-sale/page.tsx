"use client";

import { Upload, CheckCircle, AlertCircle, Loader2, Eye, Trash2, X, RefreshCw, Settings, Check } from 'lucide-react';
import { Fragment, useState, useEffect, useRef } from 'react';

import { IndexCell, IdCell, PartyCell, NumCell, TextCell, Pill, PillCell, ActionsCell, inr, shortDate, matchTone, matchLabel } from '@/components/table-cells';
const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:8000";
const API_BASE = `${BACKEND_URL}/api/v1`;

type Tab = 'all' | 'missing_data' | 'not_in_register' | 'failed';

const allColumns = [
  { id: 'sale_number', label: 'Sale Number' },
  { id: 'sale_date', label: 'Date' },
  { id: 'buyer_name', label: 'Buyer Name' },
  { id: 'buyer_gstin', label: 'Buyer GSTIN' },
  { id: 'taxable_val', label: 'Taxable Value' },
  { id: 'gst_total', label: 'GST Amt (total)' },
  { id: 'cgst', label: 'CGST Amt' },
  { id: 'sgst', label: 'SGST Amt' },
  { id: 'igst', label: 'IGST Amt' },
  { id: 'total_value', label: 'Grand Total' },
  { id: 'match_status', label: 'Match Status' },
];
const defaultColumns = () => new Set(allColumns.map(c => c.id).filter(id => !['cgst', 'sgst', 'igst'].includes(id)));

const money = (n: number | null | undefined) => (n ? `₹${n.toLocaleString('en-IN')}` : '—');

export default function BillOfSaleInbox() {
  const [bills, setBills] = useState<any[]>([]);
  const [uploading, setUploading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [reconciling, setReconciling] = useState(false);
  const [reprocessingIds, setReprocessingIds] = useState<Set<number>>(new Set());
  const [engagementId, setEngagementId] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState<Tab>('all');
  const [fileToDelete, setFileToDelete] = useState<number | null>(null);
  const [showColumnSettings, setShowColumnSettings] = useState(false);
  const [visibleColumns, setVisibleColumns] = useState<Set<string>>(defaultColumns());
  const fileInputRef = useRef<HTMLInputElement>(null);

  const toggleColumn = (id: string) => {
    setVisibleColumns(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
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

  // ─── Fetch bills ────────────────────────────────────────────────────────────
  const fetchBills = async () => {
    if (!engagementId) return;
    try {
      const resp = await fetch(`${API_BASE}/bill-of-sale/${engagementId}`);
      if (resp.ok) setBills(await resp.json());
    } catch (err) { console.error("Failed to fetch bills:", err); }
    finally { setLoading(false); }
  };

  useEffect(() => { if (engagementId) fetchBills(); }, [engagementId]);

  useEffect(() => {
    if (!engagementId) return;
    const interval = setInterval(() => {
      const hasPending = bills.some(b => b.status === 'uploaded' || b.status === 'processing');
      if (hasPending) fetchBills();
    }, 3000);
    return () => clearInterval(interval);
  }, [bills, engagementId]);

  // ─── Upload ─────────────────────────────────────────────────────────────────
  const handleUploadClick = () => fileInputRef.current?.click();

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0 || !engagementId) return;
    setUploading(true);
    for (const file of Array.from(files)) {
      const formData = new FormData();
      formData.append("file", file);
      try {
        await fetch(`${API_BASE}/bill-of-sale/upload/${engagementId}`, { method: 'POST', body: formData });
      } catch (err) { console.error("Upload failed for", file.name, err); }
    }
    setUploading(false);
    fetchBills();
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  // ─── Actions ────────────────────────────────────────────────────────────────
  const handleReprocess = async (id: number) => {
    setReprocessingIds(prev => new Set(prev).add(id));
    try {
      const resp = await fetch(`${API_BASE}/bill-of-sale/retry/${id}`, { method: 'POST' });
      if (resp.ok) {
        setBills(prev => prev.map(b => b.id === id ? { ...b, status: 'processing', match_status: null } : b));
        await fetchBills();
      }
    } catch (err) { console.error("Reprocess failed", err); }
    finally {
      setReprocessingIds(prev => { const n = new Set(prev); n.delete(id); return n; });
    }
  };

  const retryAllFailed = async () => {
    if (!engagementId) return;
    try {
      await fetch(`${API_BASE}/bill-of-sale/retry-all/${engagementId}`, { method: 'POST' });
      await fetchBills();
    } catch (err) { console.error("Retry all failed:", err); }
  };

  const confirmDelete = async () => {
    if (!fileToDelete) return;
    try {
      const resp = await fetch(`${API_BASE}/bill-of-sale/${fileToDelete}`, { method: 'DELETE' });
      if (resp.ok) { setBills(prev => prev.filter(b => b.id !== fileToDelete)); }
      else { const e = await resp.json(); alert("Failed to delete: " + (e.detail || "Unknown error")); }
    } catch (err) { alert("Error connecting to server for deletion."); }
    finally { setFileToDelete(null); }
  };

  const handleRefreshReconciliation = async () => {
    if (!engagementId) return;
    setReconciling(true);
    try {
      await new Promise(r => setTimeout(r, 100));
      const resp = await fetch(`${API_BASE}/bill-of-sale/reconcile/${engagementId}`, { method: 'POST' });
      if (resp.ok) await fetchBills();
      else { const e = await resp.json(); alert("Failed to reconcile: " + (e.detail || "Unknown error")); }
    } catch (err) { alert("Error connecting to server."); }
    finally { setReconciling(false); }
  };

  // ─── Derived state ──────────────────────────────────────────────────────────
  const isMissingData = (b: any) =>
    b.status === 'extracted' && (!b.sale_number || !b.sale_date || !b.buyer_name || !b.buyer_gstin || !b.total_value);
  const isNotInRegister = (b: any) => !!b.match_status && b.match_status !== 'matched';

  const missingDataRows = bills.filter(isMissingData);
  const notInRegisterRows = bills.filter(isNotInRegister);
  const failedRows = bills.filter(b => b.status === 'failed');

  const filteredBills =
    activeTab === 'missing_data' ? missingDataRows :
    activeTab === 'not_in_register' ? notInRegisterRows :
    activeTab === 'failed' ? failedRows : bills;

  const tabClass = (t: Tab) =>
    `shrink-0 whitespace-nowrap text-sm pb-2 px-1 transition-all flex items-center gap-2 ${activeTab === t ? 'font-bold text-blue-600 border-b-2 border-blue-600' : 'font-medium text-slate-500 hover:text-slate-700'}`;

  const emptyText =
    activeTab === 'missing_data' ? 'No bills with missing data.' :
    activeTab === 'not_in_register' ? 'Every bill of sale is matched with the sales register.' :
    activeTab === 'failed' ? 'No failed extractions.' : 'No bills of sale uploaded yet.';

  // ─── Table columns (driven by the column manager) ───────────────────────────
  const vc = visibleColumns;
  const gstOf = (b: any) => (b.cgst || 0) + (b.sgst || 0) + (b.igst || 0);
  const tableCols: { id: string; label: string; right?: boolean; cell: (b: any) => React.ReactNode }[] = ([
    { id: 'sale_number', label: 'Sale', show: vc.has('sale_number'), cell: (b: any) => <IdCell id={b.sale_number} sub={vc.has('sale_date') ? (shortDate(b.sale_date) || 'No date') : undefined} /> },
    { id: 'sale_date', label: 'Date', show: vc.has('sale_date') && !vc.has('sale_number'), cell: (b: any) => <TextCell>{shortDate(b.sale_date) || '—'}</TextCell> },
    { id: 'buyer_name', label: 'Buyer', show: vc.has('buyer_name'), cell: (b: any) => <PartyCell name={b.buyer_name} sub={vc.has('buyer_gstin') ? b.buyer_gstin : undefined} /> },
    { id: 'buyer_gstin', label: 'Buyer GSTIN', show: vc.has('buyer_gstin') && !vc.has('buyer_name'), cell: (b: any) => <TextCell mono>{b.buyer_gstin || '—'}</TextCell> },
    { id: 'taxable_val', label: 'Taxable', right: true, show: vc.has('taxable_val'), cell: (b: any) => <NumCell value={inr(b.taxable_value)} sub={vc.has('gst_total') && gstOf(b) > 0 ? `GST ${inr(gstOf(b))}` : undefined} /> },
    { id: 'gst_total', label: 'GST', right: true, show: vc.has('gst_total') && !vc.has('taxable_val'), cell: (b: any) => <NumCell value={gstOf(b) ? inr(gstOf(b)) : '—'} /> },
    { id: 'cgst', label: 'CGST', right: true, show: vc.has('cgst'), cell: (b: any) => <NumCell value={b.cgst ? inr(b.cgst) : '—'} /> },
    { id: 'sgst', label: 'SGST', right: true, show: vc.has('sgst'), cell: (b: any) => <NumCell value={b.sgst ? inr(b.sgst) : '—'} /> },
    { id: 'igst', label: 'IGST', right: true, show: vc.has('igst'), cell: (b: any) => <NumCell value={b.igst ? inr(b.igst) : '—'} /> },
    { id: 'total_value', label: 'Grand Total', right: true, show: vc.has('total_value'), cell: (b: any) => <NumCell strong value={inr(b.total_value)} /> },
    {
      id: 'match_status', label: 'Match Status', show: vc.has('match_status'),
      cell: (b: any) => b.match_status
        ? <PillCell tone={matchTone(b.match_status)} icon={b.match_status === 'matched' ? <CheckCircle size={11} /> : <AlertCircle size={11} />}>{matchLabel(b.match_status)}</PillCell>
        : b.status === 'failed'
          ? <PillCell tone="danger" icon={<AlertCircle size={11} />}>Extraction failed</PillCell>
          : <PillCell tone="neutral" icon={<Loader2 size={11} className="animate-spin" />}>Processing</PillCell>,
    },
  ] as any[]).filter((c) => c.show);

  // ─── Render ─────────────────────────────────────────────────────────────────
  return (
    <>
      <div className="space-y-6">
        <div className="flex flex-col items-center gap-4 rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm sm:flex-row sm:justify-between sm:text-left">
          <div>
            <h1 className="text-[2rem] leading-[1.08] text-foreground sm:text-[2.6rem]">Bill of Sale Inbox</h1>
            <p className="text-slate-500 text-sm">Manage and review sales vouchers for this engagement.</p>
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
                  <span>Upload Bills of Sale</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Tabs + Actions Bar */}
        <div className="flex flex-col items-center gap-3 border-b border-slate-200 pb-3 lg:flex-row lg:items-center lg:justify-between lg:pb-1">
          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 sm:gap-x-6 lg:justify-start">
            <button onClick={() => setActiveTab('all')} className={tabClass('all')}>All Bills</button>
            <button onClick={() => setActiveTab('missing_data')} className={tabClass('missing_data')}>
              Missing Data
              {missingDataRows.length > 0 && (
                <span className="bg-amber-500 text-white text-[9px] font-black px-1.5 py-0.5 rounded-full">{missingDataRows.length}</span>
              )}
            </button>
            <button onClick={() => setActiveTab('not_in_register')} className={tabClass('not_in_register')}>
              Not in Sales Register
              {notInRegisterRows.length > 0 && (
                <span className="bg-rose-500 text-white text-[9px] font-black px-1.5 py-0.5 rounded-full">{notInRegisterRows.length}</span>
              )}
            </button>
            <button onClick={() => setActiveTab('failed')} className={tabClass('failed')}>
              Failed
              {failedRows.length > 0 && (
                <span className="bg-orange-500 text-white text-[9px] font-black px-1.5 py-0.5 rounded-full">{failedRows.length}</span>
              )}
            </button>
          </div>

          <div className="relative flex flex-wrap items-center justify-center gap-2 lg:justify-end">
            {activeTab === 'failed' && failedRows.length > 0 && (
              <button
                onClick={retryAllFailed}
                className="flex items-center gap-2 text-xs font-bold bg-violet-100 text-violet-700 px-3 py-1.5 rounded-lg hover:bg-violet-200 transition-colors"
              >
                <RefreshCw size={14} /> Retry All Failed
              </button>
            )}
            {activeTab === 'all' && (
              <>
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
                    <div className="absolute right-0 top-full mt-2 w-56 bg-white border border-slate-200 rounded-xl shadow-xl z-20 overflow-hidden">
                      <div className="px-4 py-3 border-b border-slate-100 bg-slate-50/50">
                        <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Manage Columns</p>
                      </div>
                      <div className="p-2 max-h-80 overflow-y-auto">
                        {allColumns.map(col => (
                          <button
                            key={col.id}
                            onClick={() => toggleColumn(col.id)}
                            className="w-full flex items-center justify-between px-3 py-2 rounded-lg hover:bg-slate-50 transition-colors"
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
                          onClick={() => setVisibleColumns(defaultColumns())}
                          className="w-full py-1.5 text-[10px] font-bold text-blue-600 hover:bg-blue-50 rounded-md transition-colors"
                        >
                          Reset to Default
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </>
            )}
          </div>
        </div>

        {/* phone: one card per bill */}
        <div className="grid gap-3 sm:grid-cols-2 xl:hidden">
          {loading ? (
            <div className="py-16 text-center"><Loader2 className="animate-spin mx-auto text-slate-400" /></div>
          ) : filteredBills.length === 0 ? (
            <div className="audit-card py-12 text-center text-slate-400 italic">{emptyText}</div>
          ) : filteredBills.map((b) => (
            <div key={b.id} className="audit-card space-y-3 text-center">
              <div className="flex flex-col items-center gap-1">
                <div className="min-w-0">
                  <p className="font-mono text-xs uppercase text-slate-500">{b.sale_number || b.filename}</p>
                  <p className="mt-0.5 truncate font-bold text-slate-900">{b.buyer_name || '—'}</p>
                </div>
                <p className="shrink-0 text-lg font-black text-slate-900">{money(b.total_value)}</p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-slate-500">
                <span>{b.sale_date ? new Date(b.sale_date).toLocaleDateString('en-IN') : 'No date'}</span>
                {b.buyer_gstin && <span className="font-mono">{b.buyer_gstin}</span>}
                {b.taxable_value ? <span>Taxable {money(b.taxable_value)}</span> : null}
              </div>
              <div className="flex flex-col items-center gap-3 border-t border-slate-100 pt-3">
                <div className="min-w-0">
                  {b.match_status ? (
                    <Pill tone={matchTone(b.match_status)}>{matchLabel(b.match_status)}</Pill>
                  ) : b.status === 'failed' ? (
                    <Pill tone="danger">Extraction failed</Pill>
                  ) : (
                    <Pill tone="neutral" icon={<Loader2 size={11} className="animate-spin" />}>Processing</Pill>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <a href={`${BACKEND_URL}/storage/${engagementId}/bills_of_sale/${b.filename}`} target="_blank" className="p-2 rounded hover:bg-slate-200 text-slate-600" title="View PDF"><Eye size={16} /></a>
                  <button onClick={() => handleReprocess(b.id)} className="p-2 rounded hover:bg-blue-50 text-slate-400 hover:text-blue-600" title="Reprocess"><RefreshCw size={16} /></button>
                  <button onClick={() => setFileToDelete(b.id)} className="p-2 rounded hover:bg-rose-50 text-slate-400 hover:text-rose-600" title="Delete"><Trash2 size={16} /></button>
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
              ) : filteredBills.length === 0 ? (
                <tr><td colSpan={tableCols.length + 2} className="py-20 text-center text-slate-400 font-medium text-sm">{emptyText}</td></tr>
              ) : filteredBills.map((b, i) => (
                <tr key={b.id}>
                  <IndexCell n={i + 1} />
                  {tableCols.map(c => <Fragment key={c.id}>{c.cell(b)}</Fragment>)}
                  <ActionsCell>
                    {(reconciling || reprocessingIds.has(b.id)) ? (
                      <span className="flex items-center gap-2 text-xs font-bold text-blue-600">
                        <Loader2 size={14} className="animate-spin" /> {reprocessingIds.has(b.id) ? 'Processing…' : 'Reconciling…'}
                      </span>
                    ) : (
                      <>
                        <a href={`${BACKEND_URL}/storage/${engagementId}/bills_of_sale/${b.filename}`} target="_blank" title="View PDF"><Eye size={16} /></a>
                        <button onClick={() => handleReprocess(b.id)} title="Reprocess"><RefreshCw size={16} /></button>
                        <button className="danger" onClick={() => setFileToDelete(b.id)} title="Delete"><Trash2 size={16} /></button>
                      </>
                    )}
                  </ActionsCell>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Delete Confirmation Modal */}
      {fileToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="p-6">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-3">
                  <div className="bg-rose-100 p-2 rounded-full text-rose-600"><AlertCircle size={24} /></div>
                  <h3 className="text-xl font-bold text-slate-900">Delete Bill of Sale</h3>
                </div>
                <button onClick={() => setFileToDelete(null)} className="text-slate-400 hover:text-slate-600 p-1 rounded hover:bg-slate-100">
                  <X size={20} />
                </button>
              </div>
              <p className="text-slate-600">Are you sure you want to permanently delete this bill of sale? This will remove the PDF and all extraction data. This cannot be undone.</p>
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
