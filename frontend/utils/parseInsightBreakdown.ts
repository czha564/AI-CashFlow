/**
 * Parse breakdown data from AI insight text
 * Extracts numbers and categories mentioned in the insight
 */

export interface InflowBreakdown {
  paymentsReceived: number;
  expectedCollections: number;
  overdueExpected: number;
}

export interface OutflowBreakdown {
  categories: Array<{ name: string; amount: number }>;
}

export interface NetFlowBreakdown {
  health: 'Good' | 'Warning' | 'Critical';
  trend: string;
  cashRunway: string;
}

export function parseInflowBreakdown(insightText: string, summary: { inflow: number }): InflowBreakdown {
  const breakdown: InflowBreakdown = {
    paymentsReceived: 0,
    expectedCollections: 0,
    overdueExpected: 0,
  };

  if (!insightText) return breakdown;

  // Extract "paid in period" or "payments received" - look for patterns like "paid $X" or "received $X"
  const paidPatterns = [
    /(?:paid|received|collected).*?(?:in period|this month|within).*?\$?([\d,]+)/i,
    /(?:payments received|cash received).*?\$?([\d,]+)/i,
  ];
  
  for (const pattern of paidPatterns) {
    const match = insightText.match(pattern);
    if (match) {
      breakdown.paymentsReceived = parseFloat(match[1].replace(/,/g, '')) || 0;
      break;
    }
  }

  // Extract "upcoming receivables" or "expected collections" - look for patterns like "upcoming receivables $X"
  const upcomingPatterns = [
    /(?:upcoming|expected).*?(?:receivables|collections|due).*?\$?([\d,]+)/i,
    /(?:receivables due|collections expected).*?\$?([\d,]+)/i,
  ];
  
  for (const pattern of upcomingPatterns) {
    const match = insightText.match(pattern);
    if (match) {
      breakdown.expectedCollections = parseFloat(match[1].replace(/,/g, '')) || 0;
      break;
    }
  }

  // Extract "overdue receivables" or "open overdue" - look for patterns like "overdue receivables $X"
  const overduePatterns = [
    /(?:overdue|open overdue).*?(?:receivables|amount|outstanding).*?\$?([\d,]+)/i,
    /(?:significant|open).*?overdue.*?\$?([\d,]+)/i,
  ];
  
  for (const pattern of overduePatterns) {
    const match = insightText.match(pattern);
    if (match) {
      breakdown.overdueExpected = parseFloat(match[1].replace(/,/g, '')) || 0;
      break;
    }
  }

  return breakdown;
}

export function parseOutflowBreakdown(insightText: string): OutflowBreakdown {
  const breakdown: OutflowBreakdown = {
    categories: [],
  };

  if (!insightText) return breakdown;

  // Extract specific payment mentions with amounts - look for patterns like "Warehouse Build payment: $X"
  const specificPatterns = [
    { pattern: /(?:warehouse|build).*?(?:payment|invoice).*?\$?([\d,]+)/gi, name: 'Warehouse Build' },
    { pattern: /(?:operating|expenses).*?\$?([\d,]+)/gi, name: 'Operating Expenses' },
    { pattern: /(?:supplier|vendor).*?(?:payment|invoice).*?\$?([\d,]+)/gi, name: 'Supplier Payments' },
    { pattern: /(?:rent|lease).*?\$?([\d,]+)/gi, name: 'Rent/Lease' },
    { pattern: /(?:payable|outflow).*?\$?([\d,]+)/gi, name: 'Other Payables' },
  ];

  const foundPayments = new Map<string, number>();

  specificPatterns.forEach(({ pattern, name }) => {
    const matches = insightText.matchAll(pattern);
    for (const match of matches) {
      const amount = parseFloat(match[1].replace(/,/g, ''));
      if (amount > 0) {
        const existingAmount = foundPayments.get(name) || 0;
        // Take the larger amount if multiple matches
        if (amount > existingAmount) {
          foundPayments.set(name, amount);
        }
      }
    }
  });

  // Convert map to array
  breakdown.categories = Array.from(foundPayments.entries())
    .map(([name, amount]) => ({ name, amount }))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 5);

  return breakdown;
}

export function parseNetFlowBreakdown(
  insightText: string,
  netFlow: number,
  previousNetFlow?: number
): NetFlowBreakdown {
  const breakdown: NetFlowBreakdown = {
    health: 'Good',
    trend: 'Stable',
    cashRunway: 'N/A',
  };

  if (!insightText) return breakdown;

  // Determine health based on net flow and text
  if (netFlow < 0) {
    breakdown.health = 'Critical';
  } else if (netFlow < 10000) {
    breakdown.health = 'Warning';
  } else {
    breakdown.health = 'Good';
  }

  // Determine trend
  if (previousNetFlow !== undefined) {
    const change = netFlow - previousNetFlow;
    const percentChange = previousNetFlow !== 0 ? (change / Math.abs(previousNetFlow)) * 100 : 0;
    
    if (percentChange > 10) {
      breakdown.trend = `Up ${percentChange.toFixed(0)}% vs last month`;
    } else if (percentChange < -10) {
      breakdown.trend = `Down ${Math.abs(percentChange).toFixed(0)}% vs last month`;
    } else {
      breakdown.trend = 'Stable vs last month';
    }
  } else {
    breakdown.trend = 'No comparison data';
  }

  // Extract cash runway if mentioned
  const runwayMatch = insightText.match(/(?:runway|cash.*?months?|buffer).*?(\d+)/i);
  if (runwayMatch) {
    breakdown.cashRunway = `${runwayMatch[1]} months`;
  }

  return breakdown;
}

