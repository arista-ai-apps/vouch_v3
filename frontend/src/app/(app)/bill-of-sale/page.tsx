"use client";

import { Upload, CheckCircle, AlertCircle, Loader2, Eye, Trash2, X, RefreshCw, Settings, Check } from 'lucide-react';
import { useState, useEffect, useRef } from 'react';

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

  // ─── Render ─────────────────────────────────────────────────────────────────
  return (
    <>
      <div className="space-y-6">
        <div className="flex justify-between items-center bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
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
        <div className="flex flex-col gap-3 border-b border-slate-200 pb-1 lg:flex-row lg:items-center lg:justify-between">
          <div className="scroll-x flex items-center gap-5 sm:gap-6">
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

          <div className="flex flex-wrap items-center gap-2 relative">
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
            <div key={b.id} className="audit-card space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-mono text-xs uppercase text-slate-500">{b.sale_number || b.filename}</p>
                  <p className="mt-0.5 truncate font-bold text-slate-900">{b.buyer_name || '—'}</p>
                </div>
                <p className="shrink-0 font-black text-slate-900">{money(b.total_value)}</p>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                <span>{b.sale_date ? new Date(b.sale_date).toLocaleDateString('en-IN') : 'No date'}</span>
                {b.buyer_gstin && <span className="font-mono">{b.buyer_gstin}</span>}
                {b.taxable_value ? <span>Taxable {money(b.taxable_value)}</span> : null}
              </div>
              <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                <div className="min-w-0">
                  {b.match_status ? (
                    <span className={`text-[10px] font-black uppercase tracking-tight ${b.match_status === 'matched' ? 'text-emerald-600' : 'text-rose-600'}`}>{b.match_status.replace(/_/g, ' ')}</span>
                  ) : b.status === 'failed' ? (
                    <span className="text-[10px] font-black uppercase tracking-tight text-rose-600">Extraction failed</span>
                  ) : (
                    <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase italic text-slate-400"><Loader2 size={10} className="animate-spin" /> Processing...</span>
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
        <div className="hidden xl:block audit-card p-0 overflow-x-auto bg-white shadow-xl shadow-slate-100 border-slate-200">
          <table className="w-full">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200">
                <th className="audit-table-header text-center w-10">#</th>
                {visibleColumns.has('sale_number') && <th className="audit-table-header">Sale Number</th>}
                {visibleColumns.has('sale_date') && <th className="audit-table-header">Sale Date</th>}
                {visibleColumns.has('buyer_name') && <th className="audit-table-header">Buyer Name</th>}
                {visibleColumns.has('buyer_gstin') && !visibleColumns.has('buyer_name') && <th className="audit-table-header">Buyer GSTIN</th>}
                {visibleColumns.has('taxable_val') && <th className="audit-table-header text-right">Taxable Val</th>}
                {visibleColumns.has('gst_total') && <th className="audit-table-header text-right">GST Amt</th>}
                {visibleColumns.has('cgst') && <th className="audit-table-header text-right">CGST Amt</th>}
                {visibleColumns.has('sgst') && <th className="audit-table-header text-right">SGST Amt</th>}
                {visibleColumns.has('igst') && <th className="audit-table-header text-right">IGST Amt</th>}
                {visibleColumns.has('total_value') && <th className="audit-table-header text-right">Grand Total</th>}
                {visibleColumns.has('match_status') && <th className="audit-table-header text-right">Match Status</th>}
                <th className="audit-table-header text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={visibleCount} className="py-20 text-center"><Loader2 className="animate-spin mx-auto text-slate-400" /></td></tr>
              ) : filteredBills.length === 0 ? (
                <tr><td colSpan={visibleCount} className="py-20 text-center text-slate-400 italic font-medium text-sm">{emptyText}</td></tr>
              ) : filteredBills.map((b, i) => (
                <tr key={b.id} className="hover:bg-blue-50/30 group transition-colors border-b border-slate-100 last:border-0">
                  <td className="audit-table-cell text-center text-slate-400 font-mono">{i + 1}</td>

                  {visibleColumns.has('sale_number') && (
                    <td className="audit-table-cell font-mono text-slate-600 uppercase">{b.sale_number || '—'}</td>
                  )}
                  {visibleColumns.has('sale_date') && (
                    <td className="audit-table-cell text-slate-500">
                      {b.sale_date ? new Date(b.sale_date).toLocaleDateString('en-IN') : '—'}
                    </td>
                  )}
                  {visibleColumns.has('buyer_name') && (
                    <td className="audit-table-cell">
                      <p className="font-bold text-slate-800">{b.buyer_name || '—'}</p>
                      {visibleColumns.has('buyer_gstin') && b.buyer_gstin && <p className="mt-0.5 font-mono text-slate-500">{b.buyer_gstin}</p>}
                    </td>
                  )}
                  {visibleColumns.has('buyer_gstin') && !visibleColumns.has('buyer_name') && (
                    <td className="audit-table-cell font-mono text-[10px] text-slate-500">{b.buyer_gstin || '—'}</td>
                  )}
                  {visibleColumns.has('taxable_val') && (
                    <td className="audit-table-cell text-right font-medium text-slate-600">{money(b.taxable_value)}</td>
                  )}
                  {visibleColumns.has('gst_total') && (
                    <td className="audit-table-cell text-right text-slate-600">{money((b.cgst || 0) + (b.sgst || 0) + (b.igst || 0))}</td>
                  )}
                  {visibleColumns.has('cgst') && (
                    <td className="audit-table-cell text-right text-slate-500">{money(b.cgst)}</td>
                  )}
                  {visibleColumns.has('sgst') && (
                    <td className="audit-table-cell text-right text-slate-500">{money(b.sgst)}</td>
                  )}
                  {visibleColumns.has('igst') && (
                    <td className="audit-table-cell text-right text-slate-500">{money(b.igst)}</td>
                  )}
                  {visibleColumns.has('total_value') && (
                    <td className="audit-table-cell text-right font-black text-slate-900">{money(b.total_value)}</td>
                  )}

                  {visibleColumns.has('match_status') && (
                    <td className="audit-table-cell text-right">
                      <div className="flex items-center justify-end gap-2">
                        {b.match_status ? (
                          <div className="flex items-center gap-1.5">
                            {b.match_status === 'matched'
                              ? <CheckCircle size={12} className="text-emerald-500" />
                              : <AlertCircle size={12} className="text-rose-500" />}
                            <span className={`text-[9px] font-black uppercase tracking-tighter ${b.match_status === 'matched' ? 'text-emerald-600' : 'text-rose-600'}`}>
                              {b.match_status.replace(/_/g, ' ')}
                            </span>
                          </div>
                        ) : b.status === 'failed' ? (
                          <div className="flex items-center gap-1.5 text-rose-600 animate-pulse">
                            <AlertCircle size={12} />
                            <span className="text-[9px] font-black uppercase tracking-tighter">Extraction Failed</span>
                          </div>
                        ) : (
                          <span className="text-[9px] font-bold text-slate-400 uppercase italic flex items-center gap-1.5">
                            <Loader2 size={10} className="animate-spin" /> Processing...
                          </span>
                        )}
                      </div>
                    </td>
                  )}

                  <td className="audit-table-cell text-right">
                    {(reconciling || reprocessingIds.has(b.id)) ? (
                      <div className="flex items-center justify-end gap-2 text-blue-600 animate-pulse">
                        <Loader2 size={12} className="animate-spin" />
                        <span className="text-[10px] font-black uppercase tracking-tighter">
                          {reprocessingIds.has(b.id) ? 'Processing...' : 'Reconciling...'}
                        </span>
                      </div>
                    ) : (
                      <div className="flex items-center justify-end gap-2">
                        <a href={`${BACKEND_URL}/storage/${engagementId}/bills_of_sale/${b.filename}`} target="_blank"
                          className="p-1.5 rounded hover:bg-slate-200 text-slate-600" title="View PDF"><Eye size={14} /></a>
                        <button onClick={() => handleReprocess(b.id)}
                          className="p-1.5 rounded hover:bg-blue-50 text-slate-400 hover:text-blue-600 transition-colors" title="Reprocess">
                          <RefreshCw size={14} />
                        </button>
                        <button onClick={() => setFileToDelete(b.id)}
                          className="p-1.5 rounded hover:bg-rose-50 text-slate-400 hover:text-rose-600 transition-colors" title="Delete">
                          <Trash2 size={14} />
                        </button>
                      </div>
                    )}
                  </td>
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
