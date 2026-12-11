import React from 'react';
import { TrendingUp, TrendingDown, AlertCircle, CheckCircle2, DollarSign } from 'lucide-react';
import { Theme } from '../types';
import { InflowBreakdown, OutflowBreakdown, NetFlowBreakdown } from '../utils/parseInsightBreakdown';

interface FinancialCardTooltipProps {
    type: 'inflow' | 'outflow' | 'netflow';
    breakdown: InflowBreakdown | OutflowBreakdown | NetFlowBreakdown;
    theme?: Theme;
    insightText?: string;
}

export const FinancialCardTooltip: React.FC<FinancialCardTooltipProps> = ({
    type,
    breakdown,
    theme = 'light',
    insightText = '',
}) => {
    // Always use dark theme for tooltips
    const textPrimary = 'text-white';
    const textSecondary = 'text-[#888]';
    const bgDark = 'bg-black';
    const borderAccent = type === 'inflow' ? 'border-[#10b981]' : type === 'outflow' ? 'border-[#ff3366]' : 'border-[#3b82f6]';

    const formatCurrency = (val: number) => {
        return new Intl.NumberFormat('en-US', {
            style: 'currency',
            currency: 'NZD',
            maximumFractionDigits: 0,
        }).format(val || 0);
    };

    if (type === 'inflow') {
        const inflowBreakdown = breakdown as InflowBreakdown;
        // Show only one key metric - prioritize expected collections
        const displayAmount = inflowBreakdown.expectedCollections > 0
            ? inflowBreakdown.expectedCollections
            : inflowBreakdown.overdueExpected > 0
                ? inflowBreakdown.overdueExpected
                : inflowBreakdown.paymentsReceived;
        const displayLabel = inflowBreakdown.expectedCollections > 0
            ? 'Expected'
            : inflowBreakdown.overdueExpected > 0
                ? 'Overdue'
                : 'Received';

        return (
            <div className={`absolute inset-0 flex flex-col items-center justify-center text-center ${bgDark} z-10 pointer-events-none`}>
                <div className={`text-lg font-bold mb-1 text-white uppercase`}>{displayLabel}</div>
                <div className={`text-2xl font-black text-[#10b981]`}>
                    {formatCurrency(displayAmount)}
                </div>
            </div>
        );
    }

    if (type === 'outflow') {
        const outflowBreakdown = breakdown as OutflowBreakdown;

        // Extract payables due amount from insight text
        // Pattern: "Payables due within the month amount to $13,778"
        const payablesMatch = insightText.match(/payables?\s+due\s+(?:within|in).*?(?:amount\s+to|total|are)\s+\$?([\d,]+)/i);
        const totalPayables = payablesMatch
            ? parseFloat(payablesMatch[1].replace(/,/g, ''))
            : outflowBreakdown.categories.reduce((sum, cat) => sum + cat.amount, 0);

        return (
            <div className={`absolute inset-0 flex flex-col items-center justify-center text-center ${bgDark} z-10 pointer-events-none`}>
                <div className={`text-lg font-bold mb-1 text-white uppercase`}>Payables Due</div>
                <div className={`text-2xl font-black text-[#ff3366]`}>
                    {formatCurrency(totalPayables)}
                </div>
            </div>
        );
    }

    if (type === 'netflow') {
        const netFlowBreakdown = breakdown as NetFlowBreakdown;
        const healthColors = {
            Good: 'text-[#ccff00]', // Neon green
            Warning: 'text-orange-500',
            Critical: 'text-[#ff3366]',
        };

        const healthIcons = {
            Good: CheckCircle2,
            Warning: AlertCircle,
            Critical: AlertCircle,
        };

        const HealthIcon = healthIcons[netFlowBreakdown.health];

        return (
            <div className={`absolute inset-0 flex flex-col items-center justify-center text-center ${bgDark} z-10 pointer-events-none`}>
                <div className={`text-lg font-bold mb-1 text-white uppercase`}>Status</div>
                <div className={`text-2xl font-black ${healthColors[netFlowBreakdown.health]}`}>
                    {netFlowBreakdown.health}
                </div>
            </div>
        );
    }

    return null;
};

