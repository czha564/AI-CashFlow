import React from 'react';
import { Theme } from '../types';
import { InflowBreakdown, OutflowBreakdown, NetFlowBreakdown } from '../utils/parseInsightBreakdown';

interface FinancialCardDetailProps {
  type: 'inflow' | 'outflow' | 'netflow';
  breakdown: InflowBreakdown | OutflowBreakdown | NetFlowBreakdown;
  insightText?: string;
}

export const FinancialCardDetail: React.FC<FinancialCardDetailProps> = ({
  type,
  breakdown,
  insightText = '',
}) => {
  // Third layer: green background with black text labels and black figures
  const bgGreen = 'bg-[#ccff00]';
  const textLabel = 'text-black';
  const textFigure = 'text-black';

  const formatCurrency = (val: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'NZD',
      maximumFractionDigits: 0,
    }).format(val || 0);
  };

  if (type === 'inflow') {
    const inflowBreakdown = breakdown as InflowBreakdown;
    
    // Extract biggest customer and installment info from insight text
    // Look for patterns like customer names with installments
    const customerPatterns = [
      /"([^"]+)"\s*\(?\$?([\d,]+)\)?/gi, // "Customer Name" ($amount)
      /(?:from|including)\s+"([^"]+)"\s*\(?\$?([\d,]+)\)?/gi,
      /(?:installment|payment).*?"([^"]+)"\s*\(?\$?([\d,]+)\)?/gi,
    ];
    
    const seenCustomers = new Map<string, { installments: number; amounts: number[] }>();
    
    // Extract all customer mentions with amounts
    customerPatterns.forEach(pattern => {
      const matches = insightText.matchAll(pattern);
      for (const match of matches) {
        const name = match[1];
        const amount = parseFloat(match[2]?.replace(/,/g, '') || '0');
        if (name && amount > 0) {
          if (!seenCustomers.has(name)) {
            seenCustomers.set(name, { installments: 0, amounts: [] });
          }
          const data = seenCustomers.get(name)!;
          data.installments++;
          data.amounts.push(amount);
        }
      }
    });
    
    // Also look for installment count patterns
    const installmentCountPattern = /(\d+)\s+installments?/gi;
    const installmentMatches = insightText.matchAll(installmentCountPattern);
    for (const match of installmentMatches) {
      const matchIndex = insightText.indexOf(match[0]);
      const context = insightText.substring(Math.max(0, matchIndex - 50), matchIndex + 50);
      const nameMatch = context.match(/"([^"]+)"/);
      if (nameMatch) {
        const name = nameMatch[1];
        if (!seenCustomers.has(name)) {
          seenCustomers.set(name, { installments: 0, amounts: [] });
        }
        seenCustomers.get(name)!.installments = parseInt(match[1], 10);
      }
    }
    
    // Find biggest customer (by total amount)
    let biggestCustomer: { name: string; installments: number; largest: number } | null = null;
    let maxTotal = 0;
    
    seenCustomers.forEach((data, name) => {
      const total = data.amounts.reduce((sum, amt) => sum + amt, 0);
      const largest = data.amounts.length > 0 ? Math.max(...data.amounts) : 0;
      const installments = data.installments || data.amounts.length || 1;
      
      if (total > maxTotal || (total === maxTotal && installments > (biggestCustomer?.installments || 0))) {
        maxTotal = total;
        biggestCustomer = { name, installments, largest };
      }
    });
    
    // Fallback if no customer found
    if (!biggestCustomer) {
      biggestCustomer = {
        name: 'N/A',
        installments: 0,
        largest: 0
      };
    }
    
    return (
      <div className={`absolute inset-0 flex flex-col items-center justify-center text-center ${bgGreen} z-20`}>
        <div className={`text-lg font-bold mb-1 ${textLabel} uppercase`}>Biggest Customer</div>
        <div className={`text-xl font-black ${textFigure} mb-2`}>
          {biggestCustomer.name}
        </div>
        <div className={`text-sm ${textLabel}`}>
          {biggestCustomer.installments} installments {biggestCustomer.largest > 0 && `(largest: ${formatCurrency(biggestCustomer.largest)})`}
        </div>
      </div>
    );
  }

  if (type === 'outflow') {
    const outflowBreakdown = breakdown as OutflowBreakdown;

    // Extract total contract numbers from insight text
    // Look for patterns like "X contracts" related to payables/outflow
    const contractPatterns = [
      /(\d+)\s+contracts?.*?(?:payable|outflow|due)/gi, // Added 'g' flag
      /(?:payable|outflow|due).*?(\d+)\s+contracts?/gi, // Added 'g' flag
      /(\d+)\s+contracts?/gi, // General pattern as fallback
    ];

    let totalContracts = 0;

    // Try each pattern
    for (const pattern of contractPatterns) {
      const matches = insightText.matchAll(pattern);
      for (const match of matches) {
        const count = parseInt(match[1], 10);
        if (count > totalContracts) {
          totalContracts = count;
        }
      }
      // If we found a match with the first two patterns (more specific), use it
      if (totalContracts > 0 && pattern !== contractPatterns[2]) {
        break;
      }
    }
    
    return (
      <div className={`absolute inset-0 flex flex-col items-center justify-center text-center ${bgGreen} z-20`}>
        <div className={`text-lg font-bold mb-1 ${textLabel} uppercase`}>Total Contracts</div>
        <div className={`text-2xl font-black ${textFigure}`}>
          {totalContracts || 0}
        </div>
      </div>
    );
  }

  if (type === 'netflow') {
    const netFlowBreakdown = breakdown as NetFlowBreakdown;

    // Extract overdue rate from insight text
    // Try multiple patterns to find contract counts
    let overdueCount = 0;
    let upcomingCount = 0;

    // Pattern 1: "X contracts" before/after "overdue"
    // Using match() instead of matchAll() for single match patterns
    const overduePattern1 = insightText.match(/(\d+)\s+contracts?.*?(?:overdue|open overdue)/i);
    const overduePattern2 = insightText.match(/(?:overdue|open overdue).*?from\s+(\d+)\s+contracts?/i);
    const overduePattern3 = insightText.match(/(?:overdue|open overdue).*?(\d+)\s+contracts?/i);

    if (overduePattern1) overdueCount = parseInt(overduePattern1[1], 10);
    else if (overduePattern2) overdueCount = parseInt(overduePattern2[1], 10);
    else if (overduePattern3) overdueCount = parseInt(overduePattern3[1], 10);

    // Pattern 2: "X contracts" before/after "upcoming" or "due within"
    const upcomingPattern1 = insightText.match(/(\d+)\s+contracts?.*?(?:upcoming|due within|due in)/i);
    const upcomingPattern2 = insightText.match(/(?:upcoming|due within|due in).*?from\s+(\d+)\s+contracts?/i);
    const upcomingPattern3 = insightText.match(/(?:upcoming|due within|due in).*?(\d+)\s+contracts?/i);

    if (upcomingPattern1) upcomingCount = parseInt(upcomingPattern1[1], 10);
    else if (upcomingPattern2) upcomingCount = parseInt(upcomingPattern2[1], 10);
    else if (upcomingPattern3) upcomingCount = parseInt(upcomingPattern3[1], 10);

    const totalCount = overdueCount + upcomingCount;

    // Calculate overdue rate percentage
    const overdueRate = totalCount > 0 ? Math.round((overdueCount / totalCount) * 100) : 0;
    
    return (
      <div className={`absolute inset-0 flex flex-col items-center justify-center text-center ${bgGreen} z-20`}>
        <div className={`text-lg font-bold mb-1 ${textLabel} uppercase`}>Overdue Rate</div>
        <div className={`text-2xl font-black ${textFigure}`}>
          {overdueRate}%
        </div>
        <div className={`text-sm ${textLabel} mt-1`}>
          {overdueCount} of {totalCount || 0}
        </div>
      </div>
    );
  }

  return null;
};

