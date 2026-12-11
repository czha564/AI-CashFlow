import React, { useMemo, useState } from 'react';
import { renderHighlightedInsightText } from '../utils/highlightInsightText';
import type { ParsedInsightModules, InsightModuleKey } from '../utils/parseInsightModules';

function normalizeActionPlanForCard(text: string) {
  const lines = String(text || '').split('\n');
  const out: string[] = [];
  let inRisk = false;

  for (const raw of lines) {
    const trimmed = raw.trim();
    if (/^Action Plan:\s*$/i.test(trimmed)) {
      // Card already has a title; remove this internal gray label (0 risk: only for this card).
      continue;
    }
    if (/^Risk Watchlist:\s*$/i.test(trimmed)) {
      inRisk = true;
      out.push(raw);
      continue;
    }
    if (inRisk) {
      // Remove leading "Risk:" prefix inside Risk Watchlist bullets.
      const m = raw.match(/^(\s*[-•]\s+)Risk:\s*(.*)$/i);
      if (m) {
        out.push(`${m[1]}${m[2]}`);
        continue;
      }
      const m2 = raw.match(/^\s*Risk:\s*(.*)$/i);
      if (m2) {
        out.push(m2[1]);
        continue;
      }
    }
    out.push(raw);
  }
  return out.join('\n').trim();
}

export function InsightMiniCards(props: {
  modules: ParsedInsightModules;
  isDark: boolean;
  compact?: boolean;
  itemCounts?: Partial<Record<InsightModuleKey, number>>;
  onOpenItems: (moduleKey: InsightModuleKey) => void;
}) {
  const { modules, isDark, compact = false, itemCounts, onOpenItems } = props;

  const cards: Array<{ key: InsightModuleKey; title: string; content: string }> = useMemo(
    () => [
      { key: 'ap_next30', title: 'Accounts Payable Due in the Next 30 Days', content: modules.ap_next30 },
      { key: 'ar_next30', title: 'Accounts Receivable Due in the Next 30 Days', content: modules.ar_next30 },
      { key: 'ar_overdue', title: 'Past-Due Accounts Receivable', content: modules.ar_overdue },
      { key: 'aging_ar', title: 'Overdue Aging Analysis (Accounts Receivable Only)', content: modules.aging_ar },
      { key: 'fixed_variable', title: 'Fixed vs Variable Expenses Analysis', content: modules.fixed_variable },
      { key: 'action_plan', title: 'Action Plan + Risk', content: normalizeActionPlanForCard(modules.action_plan) }
    ],
    [modules.ap_next30, modules.ar_next30, modules.ar_overdue, modules.aging_ar, modules.fixed_variable, modules.action_plan]
  );

  // Default-collapsed: these 5 sections can be expanded by user; Action Plan stays unchanged.
  const collapsibleKeys = useMemo<Set<InsightModuleKey>>(
    () => new Set(['ap_next30', 'ar_next30', 'ar_overdue', 'aging_ar', 'fixed_variable', 'action_plan']),
    []
  );
  const [expanded, setExpanded] = useState<Set<InsightModuleKey>>(() => new Set(['action_plan']));

  // One connected container with light borders + dividers (more cohesive)
  const containerClass = `border ${isDark ? 'border-white/15 bg-[#0f0f0f]' : 'border-black/15 bg-white'} ${
    compact ? '' : ''
  }`;
  const dividerClass = isDark ? 'divide-y divide-white/10' : 'divide-y divide-black/10';
  const headerClass = isDark ? 'bg-[#141414]' : 'bg-slate-50';

  return (
    <div className={`${containerClass} ${dividerClass}`}>
      {cards.map((c) => {
        const count = itemCounts?.[c.key];
        const isCollapsible = collapsibleKeys.has(c.key);
        const isExpanded = !isCollapsible || expanded.has(c.key);
        const showItemsButton = c.key !== 'fixed_variable';
        return (
          <div key={c.key} className="min-w-0">
            <div className={`px-4 py-3 ${headerClass}`}>
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0 flex items-center gap-2">
                  {isCollapsible && (
                    <button
                      type="button"
                      onClick={() =>
                        setExpanded((prev) => {
                          const next = new Set(prev);
                          if (next.has(c.key)) next.delete(c.key);
                          else next.add(c.key);
                          return next;
                        })
                      }
                      className={`shrink-0 w-6 h-6 grid place-items-center text-[12px] font-black border ${
                        isDark ? 'border-white/30 bg-[#1b1b1b] hover:bg-[#232323] text-white' : 'border-black/30 bg-white hover:bg-slate-100'
                      }`}
                      aria-expanded={isExpanded}
                      aria-controls={`insight-card-${c.key}`}
                      aria-label={isExpanded ? '收起' : '展开'}
                      title={isExpanded ? '收起' : '展开'}
                    >
                      {isExpanded ? '▾' : '▸'}
                    </button>
                  )}
                  <div className="font-black uppercase tracking-wider text-[11px] truncate">{c.title}</div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {showItemsButton && (
                    <button
                      type="button"
                      onClick={() => onOpenItems(c.key)}
                      className={`px-3 py-1 text-[10px] font-black uppercase border ${
                        isDark ? 'border-white/30 bg-[#1b1b1b] hover:bg-[#232323] text-white' : 'border-black/30 bg-white hover:bg-slate-100'
                      }`}
                      title="View related items"
                    >
                      {typeof count === 'number' ? `Items ${count}` : 'Items'}
                    </button>
                  )}
                </div>
              </div>
            </div>
            {isExpanded && (
              <div id={`insight-card-${c.key}`} className={compact ? 'px-4 py-3' : 'px-4 py-4'}>
                <div className={`font-mono text-[11px] font-bold leading-snug ${isDark ? 'text-white/80' : 'text-slate-700'} whitespace-pre-wrap`}>
                  {c.content ? (
                    renderHighlightedInsightText(c.content, isDark)
                  ) : (
                    <span className={isDark ? 'text-white/40' : 'text-slate-400'}>No content.</span>
                  )}
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

