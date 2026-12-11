export type InsightModuleKey =
  | 'ar_overdue'
  | 'ap_next30'
  | 'ar_next30'
  | 'aging_ar'
  | 'fixed_variable'
  | 'action_plan';

export interface ParsedInsightModules {
  ar_overdue: string;
  ap_next30: string;
  ar_next30: string;
  aging_ar: string;
  fixed_variable: string;
  action_plan: string;
}

function sliceBetween(text: string, startRe: RegExp, endRes: RegExp[]) {
  const m = text.match(startRe);
  if (!m || m.index == null) return '';
  const startIdx = m.index + m[0].length;
  const rest = text.slice(startIdx);
  let endIdx = rest.length;
  for (const re of endRes) {
    const em = rest.match(re);
    if (em && em.index != null) {
      endIdx = Math.min(endIdx, em.index);
    }
  }
  return rest.slice(0, endIdx).trim();
}

export function parseInsightModules(insightText: string): ParsedInsightModules {
  const text = String(insightText || '');
  const ar = sliceBetween(
    text,
    /^AR Overdue:\s*$/im,
    [/^AP\s*&\s*Next\s*30\s*Days:\s*$/im, /^AR\s*&\s*Next\s*30\s*Days:\s*$/im, /^Overdue\s*Aging\s*\(AR\s*only\):\s*$/im, /^Fixed\s*vs\s*Variable\s*\(Paid\s*Payables\):\s*$/im, /^Action\s*Plan:\s*$/im]
  );
  const ap = sliceBetween(
    text,
    /^AP\s*&\s*Next\s*30\s*Days:\s*$/im,
    [/^AR\s*&\s*Next\s*30\s*Days:\s*$/im, /^Overdue\s*Aging\s*\(AR\s*only\):\s*$/im, /^Fixed\s*vs\s*Variable\s*\(Paid\s*Payables\):\s*$/im, /^Action\s*Plan:\s*$/im]
  );
  const arNext = sliceBetween(
    text,
    /^AR\s*&\s*Next\s*30\s*Days:\s*$/im,
    [/^Overdue\s*Aging\s*\(AR\s*only\):\s*$/im, /^Fixed\s*vs\s*Variable\s*\(Paid\s*Payables\):\s*$/im, /^Action\s*Plan:\s*$/im]
  );
  const aging = sliceBetween(
    text,
    /^Overdue\s*Aging\s*\(AR\s*only\):\s*$/im,
    [/^Fixed\s*vs\s*Variable\s*\(Paid\s*Payables\):\s*$/im, /^Action\s*Plan:\s*$/im]
  );
  const fv = sliceBetween(
    text,
    /^Fixed\s*vs\s*Variable\s*\(Paid\s*Payables\):\s*$/im,
    [/^Action\s*Plan:\s*$/im]
  );

  // Action plan includes its sub-sections; keep the label so the highlighter styles it nicely.
  const actionLabelMatch = text.match(/^Action\s*Plan:\s*$/im);
  const action = actionLabelMatch ? text.slice(actionLabelMatch.index! ).trim() : '';

  return {
    ar_overdue: ar,
    ap_next30: ap,
    ar_next30: arNext,
    aging_ar: aging,
    fixed_variable: fv,
    action_plan: action
  };
}

