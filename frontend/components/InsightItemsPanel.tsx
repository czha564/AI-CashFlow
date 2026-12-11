import React, { useMemo, useState } from 'react';
import type { InsightItemsResponse, InsightContractItem } from '../services/cashflowInsightService';

type ViewMode = 'contracts' | 'invoices';

export function InsightItemsPanel(props: {
  title: string;
  data: InsightItemsResponse;
  onClose: () => void;
  theme?: 'light' | 'dark';
}) {
  const { title, data, onClose, theme = 'light' } = props;
  const isDark = theme === 'dark';
  const [mode, setMode] = useState<ViewMode>('contracts');
  const [selected, setSelected] = useState<InsightContractItem | null>(null);

  const fmtMoney = (n: number) => `$${Math.round(Number(n || 0)).toLocaleString('en-US')}`;
  const totalItems = (Number(data.contractCount || 0) || 0) + (Number(data.invoiceCount || 0) || 0);

  const header = (
    <div className={`p-3 border-b-2 ${isDark ? 'border-white/20 bg-[#151515]' : 'border-black/20 bg-slate-50'}`}>
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-sm font-black uppercase tracking-wider truncate">{title}</div>
          <div className={`font-mono text-[10px] uppercase ${isDark ? 'text-white/60' : 'text-slate-500'}`}>
            {totalItems} items · {data.contractCount} contracts · {data.invoiceCount} invoices
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className={`px-2 py-1 text-[10px] font-black uppercase border-2 ${
            isDark ? 'border-white/30 bg-[#222] hover:bg-[#333] text-white' : 'border-black bg-white hover:bg-slate-100'
          }`}
        >
          Close
        </button>
      </div>
    </div>
  );

  const contractsList = (
    <div className="p-3 space-y-2">
      {(data.contracts || []).map((c) => (
        <button
          key={c.contractId || `${c.contractNumber || ''}-${c.contractTitle || ''}-${c.customerName || ''}`}
          type="button"
          onClick={() => {
            setSelected(c);
            setMode('invoices');
          }}
          className={`w-full text-left border-2 p-3 transition-colors ${
            isDark ? 'border-white/20 bg-[#0f0f0f] hover:bg-[#181818]' : 'border-black/20 bg-white hover:bg-slate-50'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="font-black text-xs uppercase tracking-wide truncate">
                {/* Prefer customer name in the card title */}
                {c.customerName || c.contractTitle || c.contractNumber || 'UNMAPPED_CONTRACT'}
              </div>
              <div className={`font-mono text-[10px] ${isDark ? 'text-white/60' : 'text-slate-500'}`}>
                {/* Subtitle: contract title + contract number (avoid repeating customer name) */}
                {c.contractTitle ? `${c.contractTitle}` : ''}
                {c.contractTitle && c.contractNumber ? ' · ' : ''}
                {c.contractNumber || ''}
              </div>
            </div>
            <div className="shrink-0 text-right">
              <div className={`font-mono text-[10px] uppercase ${isDark ? 'text-white/60' : 'text-slate-500'}`}>
                {c.invoiceCount} invoices
              </div>
              <div className={`font-black text-xs ${isDark ? 'text-[#7aa7ff]' : 'text-blue-600'}`}>{fmtMoney(c.totalOutstanding)}</div>
            </div>
          </div>
        </button>
      ))}
    </div>
  );

  const invoiceList = (
    <div className="p-3 space-y-2">
      <button
        type="button"
        onClick={() => {
          setMode('contracts');
          setSelected(null);
        }}
        className={`px-2 py-1 text-[10px] font-black uppercase border-2 ${
          isDark ? 'border-white/30 bg-[#222] hover:bg-[#333] text-white' : 'border-black bg-white hover:bg-slate-100'
        }`}
      >
        Back
      </button>

      {/* Detail header: no "boxed" company name; keep minimal context (Scheme A) */}
      <div className="mt-2 px-1">
        <div className="font-black text-xs uppercase tracking-wide">
          {selected?.customerName || selected?.contractTitle || selected?.contractNumber || 'Contract'}
        </div>
        <div className={`font-mono text-[10px] ${isDark ? 'text-white/60' : 'text-slate-500'}`}>
          {selected?.contractTitle ? `${selected.contractTitle}` : ''}
          {selected?.contractTitle && selected?.contractNumber ? ' · ' : ''}
          {selected?.contractNumber || ''}
        </div>
      </div>

      <div className="space-y-2">
        {(selected?.invoices || []).map((inv) => (
          <div key={inv.id} className={`border-2 p-3 ${isDark ? 'border-white/20 bg-[#0f0f0f]' : 'border-black/20 bg-white'}`}>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                {/* Primary: invoice name (stageName). Avoid using "PAYABLE · PENDING" as the headline. */}
                <div className="font-black text-xs uppercase tracking-wide truncate">
                  {inv.stageName || 'Invoice'}
                </div>
                <div className={`font-mono text-[10px] ${isDark ? 'text-white/60' : 'text-slate-500'}`}>
                  {inv.dueDate ? `due ${inv.dueDate}` : 'due n/a'}
                  {inv.invoiceDate ? ` · invoice ${inv.invoiceDate}` : ''}
                </div>
              </div>
              <div className="shrink-0 text-right">
                <div className={`font-black text-xs ${isDark ? 'text-[#7aa7ff]' : 'text-blue-600'}`}>{fmtMoney(inv.outstandingAmount)}</div>
                <div className={`font-mono text-[10px] ${isDark ? 'text-white/60' : 'text-slate-500'}`}>
                  amt {fmtMoney(inv.amount)}
                  {inv.paidAmount ? ` · paid ${fmtMoney(inv.paidAmount)}` : ''}
                </div>
              </div>
            </div>
            {/* Secondary: direction/status as a subtle badge (kept for clarity) */}
            <div className="mt-2">
              <span
                className={`inline-block font-mono text-[10px] uppercase border px-1.5 py-0.5 ${
                  isDark ? 'border-white/20 text-white/60' : 'border-black/20 text-slate-500'
                }`}
              >
                {(inv.direction || 'UNKNOWN') + ' · ' + (inv.status || 'UNKNOWN')}
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );

  const body = useMemo(() => {
    if (mode === 'contracts') return contractsList;
    return invoiceList;
  }, [mode, contractsList, invoiceList]);

  return (
    <div className={`h-full flex flex-col border-2 ${isDark ? 'border-white/20 bg-[#0a0a0a]' : 'border-black/20 bg-white'}`}>
      {header}
      <div className="flex-1 overflow-y-auto">{body}</div>
    </div>
  );
}

