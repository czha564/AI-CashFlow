import React from 'react';

const SECTION_TITLES = new Set([
  'ANALYSIS',
  'RISKS',
  'ACTION PLAN',
  'SUMMARY',
  'KEY METRICS'
]);

function getHighlightClass(isDark: boolean) {
  return isDark
    ? 'font-bold text-[#7aa7ff] bg-[#0b1f3a] px-1 rounded mx-0.5'
    : 'font-bold text-blue-600 bg-blue-50 px-1 rounded mx-0.5';
}

function getEntityHighlightClass(isDark: boolean) {
  // Entity (company/contract/project name) highlight: use a distinct color from numeric tokens.
  return isDark
    ? 'font-bold text-[#ffb86c] bg-[#2a1f0b] px-1 rounded mx-0.5'
    : 'font-bold text-amber-700 bg-amber-50 px-1 rounded mx-0.5';
}

function tokenizeLine(line: string) {
  const tokenRegex =
    /(\bNZ\$(?:\d{1,3}(?:,\d{3})*|\d+)(?:\.\d+)?\b|\$(?:\d{1,3}(?:,\d{3})*|\d+)(?:\.\d+)?|\b\d+%\b|\b\d{4}-\d{2}-\d{2}\b|\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{4}\b|"[^"]+")/g;
  return line.split(tokenRegex).filter((t) => t !== '');
}

function isSectionHeader(line: string) {
  const t = line.trim();
  if (!t) return false;
  if (SECTION_TITLES.has(t)) return true;
  return /^[A-Z][A-Z\s]{2,}$/.test(t) && t.length <= 28;
}

function shouldSkipHighlightLine(line: string) {
  const t = line.trim();
  // Do not highlight the main report title line like:
  // "Cash Flow Performance Insight (January 2026):"
  return /^Cash Flow Performance Insight\s*(?:\([^)]*\)|for\s+.+?)\s*:\s*$/i.test(t);
}

function isActionPlanLabelLine(line: string) {
  return /^Action Plan:\s*$/i.test(line.trim());
}

function splitEntities(text: string) {
  // Heuristic entity matcher for company/project/contract names:
  // - Title Case phrases with 2-6 words (e.g., "Warehouse Build Invoice", "EastBuild Construction")
  // - Optional common company suffixes
  const entityRegex =
    /(\b[A-Z][a-zA-Z0-9&.-]+(?:\s+[A-Z][a-zA-Z0-9&.-]+){1,5}(?:\s+(?:Ltd|Limited|Inc|LLC|Co|Company|Group|Holdings|Construction|Plumbing|Services|Service))?\b)/g;
  return text.split(entityRegex).filter((t) => t !== '');
}

function isLikelyEntity(ep: string) {
  const s = String(ep || '').trim();
  if (!s) return false;
  // Must look like Title Case phrase
  if (!/\b[A-Z][a-zA-Z0-9&.-]+(?:\s+[A-Z][a-zA-Z0-9&.-]+){1,}/.test(s)) return false;

  // Common finance terms that should NOT be highlighted as entities.
  if (/\bAccounts\s+(?:Receivable|Payable)\b/i.test(s)) return false;

  // Avoid highlighting generic short phrases that often appear at sentence starts.
  const stop = new Set([
    'Cash Flow',
    'Action Plan',
    'Risk Watchlist',
    'AR Overdue',
    'AP Next',
    'Next Days',
    'Overdue Aging',
    'Fixed Variable',
    'To Collect',
    'To Pay',
    'Risk Reminders'
  ]);
  if (stop.has(s)) return false;

  const words = s.split(/\s+/).filter(Boolean);
  const hasSuffix = /\b(?:Ltd|Limited|Inc|LLC|Co|Company|Group|Holdings|Construction|Plumbing|Services|Service)\b/.test(
    s
  );

  // Sentence-leading determiners/pronouns like "Our Accounts Receivable" are not entities.
  const leadingStop = new Set(['Our', 'The', 'This', 'These', 'Those', 'A', 'An']);
  if (words.length >= 2 && leadingStop.has(words[0])) {
    // Allow if it still looks like a real company name (suffix/ampersand signal).
    if (!hasSuffix && !s.includes('&')) return false;
  }

  // For 2-word phrases, require a stronger signal (ampersand or company-ish suffix).
  if (words.length <= 2) {
    if (hasSuffix) return true;
    if (s.includes('&')) return true;
    return false;
  }
  return true;
}

function renderInline(line: string, isDark: boolean) {
  const tokenHighlightClass = getHighlightClass(isDark);
  const entityHighlightClass = getEntityHighlightClass(isDark);
  const parts = tokenizeLine(line);

  return parts.map((part, idx) => {
    const isToken =
      part.startsWith('$') ||
      part.startsWith('NZ$') ||
      part.endsWith('%') ||
      /^\d{4}-\d{2}-\d{2}$/.test(part) ||
      /^(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{4}$/.test(part) ||
      (part.startsWith('"') && part.endsWith('"'));

    if (!isToken) {
      const entityParts = splitEntities(part);
      if (entityParts.length <= 1) return <React.Fragment key={idx}>{part}</React.Fragment>;
      return (
        <React.Fragment key={idx}>
          {entityParts.map((ep, j) => {
            if (!isLikelyEntity(ep)) return <React.Fragment key={j}>{ep}</React.Fragment>;
            return (
              <span key={j} className={entityHighlightClass}>
                {ep}
              </span>
            );
          })}
        </React.Fragment>
      );
    }
    return (
      <span key={idx} className={tokenHighlightClass}>
        {part}
      </span>
    );
  });
}

export function renderHighlightedInsightText(text: string, isDark: boolean) {
  const lines = String(text || '').split('\n');
  const elements: React.ReactNode[] = [];
  const titleLineClass = isDark
    ? 'text-[13px] bg-white/15 px-2 py-1 rounded'
    : 'text-[13px] bg-slate-300/80 px-2 py-1 rounded';

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i] ?? '';
    const trimmed = raw.trim();

    if (!trimmed) {
      elements.push(<div key={`spacer-${i}`} className="h-2" />);
      continue;
    }

    if (shouldSkipHighlightLine(trimmed)) {
      elements.push(
        <div key={`plain-${i}`} className={`leading-snug whitespace-pre-wrap inline-block ${titleLineClass}`}>
          {trimmed}
        </div>
      );
      continue;
    }

    if (isActionPlanLabelLine(trimmed)) {
      elements.push(
        <div key={`actionplan-label-${i}`} className={`leading-snug whitespace-pre-wrap inline-block ${titleLineClass}`}>
          {trimmed}
        </div>
      );
      // Match the visual gap of a blank line, but only if the next line isn't already blank.
      const next = (lines[i + 1] ?? '').trim();
      if (next) {
        elements.push(<div key={`actionplan-spacer-${i}`} className="h-2" />);
      }
      continue;
    }

    if (isSectionHeader(trimmed)) {
      elements.push(
        <div
          key={`section-${i}`}
          className="text-sm font-black uppercase mt-2 mb-1 tracking-wide border-b border-current/20 pb-1"
        >
          {trimmed}
        </div>
      );
      continue;
    }

    const bulletMatch = raw.match(/^(\s*[-•]\s+)(.*)$/);
    const content = bulletMatch ? bulletMatch[2] : raw;
    const prefix = bulletMatch ? bulletMatch[1] : '';

    // Special-case: list item lines often look like:
    // "1) Counterparty Name — $123,456 (due 2026-02-14, ...)"
    // Prefer highlighting the name part even if it isn't Title Case (e.g. "mmDigital ...").
    if (bulletMatch) {
      const m = content.match(/^(\d+[.)]\s+)?(.+?)\s+—\s+(.+)$/);
      if (m) {
        const numPrefix = m[1] || '';
        const name = String(m[2] || '').trim();
        const rest = String(m[3] || '').trim();
        if (name && name.length >= 3 && name.length <= 120) {
          elements.push(
            <div key={`line-${i}`} className="leading-snug whitespace-pre-wrap">
              {prefix}
              {numPrefix}
              <span className={getEntityHighlightClass(isDark)}>{name}</span> — {renderInline(rest, isDark)}
            </div>
          );
          continue;
        }
      }
    }

    const labelMatch = content.match(/^([^:]{2,40}):\s*(.*)$/);
    if (labelMatch) {
      const label = labelMatch[1];
      const rest = labelMatch[2] ?? '';
      elements.push(
        <div key={`line-${i}`} className="leading-snug whitespace-pre-wrap">
          {prefix}
          <span className="font-bold">{label}:</span> {renderInline(rest, isDark)}
        </div>
      );
      continue;
    }

    elements.push(
      <div key={`line-${i}`} className="leading-snug whitespace-pre-wrap">
        {prefix}
        {renderInline(content, isDark)}
      </div>
    );
  }

  return <>{elements}</>;
}


