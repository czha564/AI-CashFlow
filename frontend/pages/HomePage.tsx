import React, { useState, useEffect } from 'react';
import { Bell, Calendar as CalendarIcon, FileText, PieChart, Users, Briefcase, ChevronRight, ArrowUpRight, ArrowDownLeft, ChevronLeft } from 'lucide-react';
import { Contract, ContractStatus, Theme } from '../types';
import { ContractDetailModal } from '../components/ContractDetailModal';
import { getNotifications, getCalendar, NotificationData, CalendarData } from '../services/homeService';
import dayjs from 'dayjs';
// Insight 由 Analysis 页按需生成；首页不再预热

interface HomePageProps {
    onNavigate: (view: string) => void;
    contracts: Contract[];
    onOpenContract: (id: string) => void;
    onUpdateContract: (contract: Contract) => void;
    onDeleteContract: (id: string) => void;
    theme: Theme;
}

export const HomePage: React.FC<HomePageProps> = ({ onNavigate, contracts, onOpenContract, onUpdateContract, onDeleteContract, theme }) => {
    const [selectedDate, setSelectedDate] = useState<number | null>(null);
    const [selectedContract, setSelectedContract] = useState<Contract | null>(null);

    // Theme Helpers
    const isDark = theme === 'dark';
    const bgMain = isDark ? 'bg-[#0a0a0a]' : 'bg-[#f0f0f0]';
    const bgPanel = isDark ? 'bg-[#111]' : 'bg-white';
    const borderMain = isDark ? 'border-[#333]' : 'border-black';
    const textPrimary = isDark ? 'text-white' : 'text-black';
    const textSecondary = isDark ? 'text-[#888]' : 'text-slate-600';
    const shadowStyle = isDark ? '' : 'shadow-[6px_6px_0px_0px_rgba(0,0,0,1)]';

    // Calendar month/year state
    const currentDate = new Date();
    const [displayedYear, setDisplayedYear] = useState(currentDate.getFullYear());
    const [displayedMonth, setDisplayedMonth] = useState(currentDate.getMonth()); // 0-indexed

    // API data state
    const [notificationData, setNotificationData] = useState<NotificationData | null>(null);
    const [calendarData, setCalendarData] = useState<CalendarData>({});
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    // Get organization ID from environment or use default for testing
    const organizationId = import.meta.env.VITE_ORGANIZATION_ID || '33922f31-6875-47cb-a1c6-dc30cd2a60e0';

    // Fetch notification data once on mount
    useEffect(() => {
        const fetchNotifications = async () => {
            try {
                // Only show loading if we don't have data yet (prevents flash on cached data)
                if (!notificationData) {
                    setLoading(true);
                }
                setError(null);
                const notifications = await getNotifications(organizationId);
                setNotificationData(notifications);
            } catch (err) {
                console.error('Error fetching notifications:', err);
                setError('Failed to load notification data.');
            } finally {
                setLoading(false);
            }
        };
        fetchNotifications();
    }, [organizationId]);

    // ✅ 取消首页 Insight 预热（由 Analysis 页按需生成 + 14 天缓存 + Refresh 强制更新）

    // Fetch calendar data when month changes
    useEffect(() => {
        const fetchCalendar = async () => {
            try {
                const year = displayedYear;
                const month = displayedMonth + 1;
                // Calculate the last day of the month correctly (handles Feb, Apr, Jun, Sep, Nov)
                const lastDay = new Date(year, month, 0).getDate();
                const startDate = `${year}-${month.toString().padStart(2, '0')}-01`;
                const endDate = `${year}-${month.toString().padStart(2, '0')}-${lastDay.toString().padStart(2, '0')}`;
                const calendar = await getCalendar(organizationId, startDate, endDate);
                setCalendarData(calendar);
            } catch (err) {
                console.error('Error fetching calendar data:', err);
            }
        };
        fetchCalendar();
    }, [organizationId, displayedYear, displayedMonth]);

    // Separate payments by direction
    const allPendingPayments = notificationData?.pendingPayments || [];
    const payablePayments = allPendingPayments.filter((p: any) => p.direction === 'PAYABLE');
    const receivablePayments = allPendingPayments.filter((p: any) => p.direction === 'RECEIVABLE');
    const totalPayable = payablePayments.reduce((sum: number, p: any) => sum + parseFloat(p.amount || 0), 0);
    const totalReceivable = receivablePayments.reduce((sum: number, p: any) => sum + parseFloat(p.amount || 0), 0);
    const payableCount = payablePayments.length;
    const receivableCount = receivablePayments.length;
    const pendingPayments = allPendingPayments;

    const daysInMonth = new Date(displayedYear, displayedMonth + 1, 0).getDate();
    const today = currentDate.getDate();
    const isCurrentMonth = displayedYear === currentDate.getFullYear() && displayedMonth === currentDate.getMonth();
    const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

    const goToPreviousMonth = () => {
        if (displayedMonth === 0) {
            setDisplayedMonth(11);
            setDisplayedYear(displayedYear - 1);
        } else {
            setDisplayedMonth(displayedMonth - 1);
        }
        setSelectedDate(null);
    };

    const goToNextMonth = () => {
        if (displayedMonth === 11) {
            setDisplayedMonth(0);
            setDisplayedYear(displayedYear + 1);
        } else {
            setDisplayedMonth(displayedMonth + 1);
        }
        setSelectedDate(null);
    };

    const getPaymentsForDate = (day: number) => {
        const dateStr = `${displayedYear}-${(displayedMonth + 1).toString().padStart(2, '0')}-${day.toString().padStart(2, '0')}`;
        return calendarData[dateStr] || [];
    };

    const eventsOnSelectedDate = selectedDate ? getPaymentsForDate(selectedDate) : [];

    // --- RENDER ---
    return (
        <div className={`h-full ${bgMain} ${textPrimary} font-sans overflow-hidden flex flex-col p-6 gap-6`}>

            {/* 1. Main Dashboard Area (Upper Flex) - Ratio 7 */}
            <div className="flex-[7] min-h-0 grid grid-cols-1 lg:grid-cols-2 gap-6">

                {/* Notifications Panel */}
                <div className={`flex flex-col h-[500px] ${bgPanel} border-2 ${borderMain} rounded-xl overflow-hidden ${shadowStyle} transition-all`}>

                    {/* Header - Compact */}
                    <div className={`p-4 border-b-2 ${borderMain} flex justify-between items-center ${isDark ? 'bg-[#151515]' : 'bg-slate-50'}`}>
                        <div className="flex items-center gap-3">
                            <div className={`p-2 border-2 border-black ${isDark ? 'bg-[#ccff00] text-black' : 'bg-black text-[#ccff00]'}`}>
                                <Bell className="w-4 h-4" />
                            </div>
                            <div>
                                <h2 className="text-xl font-black uppercase tracking-tighter leading-none">Activity Feed</h2>
                            </div>
                        </div>
                    </div>

                    {/* Content */}
                    <div className="flex-1 flex flex-col p-4 gap-4 overflow-hidden">
                        {/* Summary Stats - Reduced Sizes */}
                        <div className="grid grid-cols-2 gap-4 shrink-0">
                            <div className={`p-3 border-2 ${isDark ? 'border-[#ff3366]/50 bg-[#1a0505]' : 'border-[#ff3366] bg-red-50'}`}>
                                <p className="font-mono text-sm font-bold text-[#ff3366] mb-1">Payable Outflow</p>
                                <p className={`text-2xl font-black ${textPrimary}`}>${totalPayable.toLocaleString()}</p>
                                <p className={`text-xs font-semibold ${textSecondary} mt-0.5`}>{payableCount} items pending</p>
                            </div>
                            <div className={`p-3 border-2 ${isDark ? 'border-[#ccff00]/50 bg-[#0a1a05]' : 'border-[#10b981] bg-emerald-50'}`}>
                                <p className={`font-mono text-sm font-bold mb-1 ${isDark ? 'text-[#ccff00]' : 'text-emerald-700'}`}>Receivable Inflow</p>
                                <p className={`text-2xl font-black ${textPrimary}`}>${totalReceivable.toLocaleString()}</p>
                                <p className={`text-xs font-semibold ${textSecondary} mt-0.5`}>{receivableCount} items pending</p>
                            </div>
                        </div>

                        {/* Scrollable List - Compact Fonts */}
                        <div className="flex-1 overflow-y-auto pr-1 space-y-2">
                            {loading ? (
                                <div className="text-center py-4 font-mono text-sm">Loading data...</div>
                            ) : pendingPayments.length === 0 ? (
                                <div className="text-center py-4 font-mono text-sm opacity-50">No pending items</div>
                            ) : (
                                pendingPayments.map((payment: any) => {
                                    const handlePaymentClick = () => {
                                        // Find the contract by contract_id
                                        const contract = contracts.find(c => c.id === payment.contract_id);
                                        if (contract) {
                                            setSelectedContract(contract);
                                        }
                                    };

                                    return (
                                        <div
                                            key={payment.id}
                                            onClick={handlePaymentClick}
                                            className={`flex items-center justify-between p-2 border-2 ${borderMain} ${isDark ? 'bg-[#151515] hover:border-[#ccff00]' : 'bg-white hover:bg-slate-50'} cursor-pointer group transition-all`}
                                        >
                                            <div className="flex items-center gap-3 overflow-hidden">
                                                <div className={`w-1.5 h-8 shrink-0 ${payment.direction === 'PAYABLE' ? 'bg-[#ff3366]' : (isDark ? 'bg-[#ccff00]' : 'bg-emerald-500')}`}></div>
                                                <div className="truncate">
                                                    <p className={`text-sm font-bold ${textPrimary} truncate`}>
                                                        {payment.contracts?.customer_name || 'Unknown'}
                                                    </p>
                                                    <div className={`flex gap-2 text-xs font-semibold font-mono ${textSecondary} mt-0.5`}>
                                                        <span>Due: {payment.due_date}</span>
                                                        <span className="opacity-50">|</span>
                                                        <span>{payment.stage_name}</span>
                                                    </div>
                                                </div>
                                            </div>
                                            <div className="text-right shrink-0">
                                                <p className={`text-base font-black font-mono ${payment.direction === 'PAYABLE' ? 'text-[#ff3366]' : (isDark ? 'text-[#ccff00]' : 'text-emerald-600')}`}>
                                                    {payment.direction === 'PAYABLE' ? '-' : '+'}${parseFloat(payment.amount).toLocaleString()}
                                                </p>
                                            </div>
                                        </div>
                                    );
                                })
                            )}
                        </div>
                    </div>
                </div>

                {/* Calendar Panel */}
                <div className={`flex flex-col h-[500px] ${bgPanel} border-2 ${borderMain} rounded-xl overflow-hidden ${shadowStyle} transition-all`}>
                    {/* Header - Compact */}
                    <div className={`p-4 border-b-2 ${borderMain} flex justify-between items-center ${isDark ? 'bg-[#151515]' : 'bg-slate-50'}`}>
                        <div className="flex items-center gap-3">
                            <div className={`p-2 border-2 border-black ${isDark ? 'bg-[#222] text-[#ccff00]' : 'bg-white text-black'}`}>
                                <CalendarIcon className="w-4 h-4" />
                            </div>
                            <div>
                                <h2 className="text-xl font-black uppercase tracking-tighter leading-none">Schedule</h2>
                            </div>
                        </div>
                        <div className="flex items-center gap-1 bg-transparent p-0.5 rounded border-2 border-transparent">
                            <button onClick={goToPreviousMonth} className={`p-1 hover:${isDark ? 'bg-[#333]' : 'bg-slate-200'} rounded`}>
                                <ChevronLeft className="w-4 h-4" />
                            </button>
                            <span className={`font-mono font-bold text-sm w-24 text-center uppercase ${isDark ? 'text-[#ccff00]' : 'text-black'}`}>
                                {monthNames[displayedMonth]}
                            </span>
                            <button onClick={goToNextMonth} className={`p-1 hover:${isDark ? 'bg-[#333]' : 'bg-slate-200'} rounded`}>
                                <ChevronRight className="w-4 h-4" />
                            </button>
                        </div>
                    </div>

                    <div className="flex-1 flex flex-col p-4 overflow-hidden h-full">
                        {/* Calendar Grid - Ratio 3:2 (approx 60% Height) */}
                        <div className="h-[60%] flex flex-col shrink-0">
                            <div className="grid grid-cols-7 gap-1 mb-2 shrink-0">
                                {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => (
                                    <div key={d} className={`text-center text-xs font-bold ${textSecondary}`}>{d}</div>
                                ))}
                            </div>
                            <div className="flex-1 min-h-0 grid grid-cols-7 grid-rows-6 gap-1">
                                {Array.from({ length: daysInMonth }).map((_, i) => {
                                    const day = i + 1;
                                    const dayPayments = getPaymentsForDate(day);
                                    const hasPayable = dayPayments.some((p: any) => p.direction === 'PAYABLE');
                                    const hasReceivable = dayPayments.some((p: any) => p.direction === 'RECEIVABLE');
                                    const isSelected = selectedDate === day;
                                    const isToday = isCurrentMonth && day === today;

                                    const hasEvents = dayPayments.length > 0;
                                    let cellBg = 'bg-transparent';
                                    let cellText = textSecondary;
                                    let borderColor = 'border-transparent';

                                    if (isSelected) {
                                        cellBg = isDark ? 'bg-[#ccff00]' : 'bg-black';
                                        cellText = isDark ? 'text-black' : 'text-white';
                                        borderColor = isDark ? 'border-[#ccff00]' : 'border-black';
                                    } else if (isToday) {
                                        cellBg = isDark ? 'bg-[#333]' : 'bg-slate-200';
                                        cellText = textPrimary;
                                    } else if (hasEvents) {
                                        cellBg = isDark ? 'bg-[#1a1a1a]' : 'bg-slate-100';
                                        cellText = textPrimary;
                                    }

                                    return (
                                        <div
                                            key={i}
                                            onClick={() => setSelectedDate(day)}
                                            className={`
                                                flex flex-col items-center justify-center cursor-pointer border rounded-md transition-all relative
                                                ${cellBg} ${cellText} ${borderColor} hover:border-current
                                            `}
                                        >
                                            <span className="text-sm font-bold">{day}</span>
                                            <div className="flex gap-0.5 mt-0.5">
                                                {hasPayable && <div className="w-1 h-1 rounded-full bg-[#ff3366]"></div>}
                                                {hasReceivable && <div className={`w-1 h-1 rounded-full ${isDark ? 'bg-[#ccff00]' : 'bg-emerald-500'}`}></div>}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>

                        {/* Daily Logs - Ratio 3:2 (approx 40% Height) */}
                        <div className={`h-[40%] border-t-2 ${borderMain} mt-3 pt-2 flex flex-col min-h-0`}>
                            <div className="flex justify-between items-center mb-2 shrink-0">
                                <h4 className={`text-xs font-bold ${textSecondary}`}>
                                    {selectedDate ? `${monthNames[displayedMonth].substring(0, 3)} ${selectedDate} Logs` : 'Select Date'}
                                </h4>
                            </div>
                            <div className="overflow-y-auto flex-1 space-y-2 pr-1">
                                {selectedDate && eventsOnSelectedDate.length > 0 ? eventsOnSelectedDate.map((payment: any) => (
                                    <div key={payment.id} className={`flex justify-between items-center p-2 border ${borderMain} ${isDark ? 'bg-[#151515]' : 'bg-slate-50'}`}>
                                        <span className="text-xs font-semibold truncate w-2/3">{payment.contracts?.customer_name || 'Unknown'}</span>
                                        <span className={`text-xs font-bold ${payment.direction === 'PAYABLE' ? 'text-[#ff3366]' : (isDark ? 'text-[#ccff00]' : 'text-emerald-600')}`}>
                                            ${parseFloat(payment.amount).toLocaleString()}
                                        </span>
                                    </div>
                                )) : (
                                    <div className={`h-full flex items-center justify-center text-xs font-mono border border-dashed ${isDark ? 'border-[#333] text-[#444]' : 'border-slate-300 text-slate-400'}`}>
                                        {selectedDate ? 'No activity for this date' : 'Select a date to view logs'}
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* 2. Quick Action Cards (Bottom Flex) - Ratio 3 */}
            <div className="flex-[3] min-h-0 grid grid-cols-2 md:grid-cols-4 gap-6">
                {[
                    { id: 'cashflow', icon: PieChart, label: 'Cash Flow', sub: 'View Cash Flow' },
                    { id: 'contracts', icon: FileText, label: 'Contracts', sub: 'Manage Agreements' },
                    { id: 'customers', icon: Users, label: 'Customers', sub: 'Client Database' },
                    { id: 'projects', icon: Briefcase, label: 'Projects', sub: 'Entity Tracking' }
                ].map((card) => (
                    <div
                        key={card.id}
                        onClick={() => onNavigate(card.id)}
                        className={`
                            relative flex items-center text-left p-6 gap-3 cursor-pointer group transition-all
                            ${bgPanel} border-2 ${borderMain} rounded-xl ${shadowStyle}
                            hover:-translate-y-1
                        `}
                    >
                        <div className={`shrink-0 p-3 border-2 ${borderMain} rounded-xl ${isDark ? 'bg-[#222] text-[#ccff00]' : 'bg-black text-white group-hover:bg-[#ccff00] group-hover:text-black transition-colors'}`}>
                            <card.icon className="w-5 h-5" />
                        </div>
                        <div className="overflow-hidden">
                            <h3 className={`text-base lg:text-lg font-black uppercase tracking-tight truncate ${textPrimary}`}>{card.label}</h3>
                            <p className={`text-xs font-semibold ${textSecondary} mt-0.5 truncate`}>&gt;&gt; {card.sub}</p>
                        </div>
                    </div>
                ))}
            </div>

            {/* Contract Detail Modal */}
            {selectedContract && (
                <ContractDetailModal
                    contract={selectedContract}
                    onClose={() => setSelectedContract(null)}
                    onUpdate={(updatedContract: Contract) => {
                        onUpdateContract(updatedContract);
                        setSelectedContract(updatedContract);
                    }}
                    onDelete={onDeleteContract}
                    theme={theme}
                />
            )}
        </div>
    );
};